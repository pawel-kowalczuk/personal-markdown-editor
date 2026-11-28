// mdast → DOM renderer for the preview.
//
// * Built with DOM APIs only (never innerHTML), so document content can't inject markup
//   or scripts. Raw HTML is rebuilt from an allowlist of harmless tags/attributes/CSS
//   (see html.ts); other tags are shown as inert text; comments are hidden.
// * Every DOM Text node that shows document text is registered as a segment with a
//   per-UTF-16-unit source span map (see textmap.ts). Offsets are stored relative to
//   the top-level block, so blocks whose source did not change are reused as-is on the
//   next render (stable DOM, preserved scroll and images, low cost while typing).
// * Block elements are recorded as scroll anchors (source line range → element).

import type { Root, Nodes, RootContent, Definition, FootnoteDefinition, ListItem, Table, Code, Html, Image, ImageReference, Link, LinkReference } from "mdast";
import type { Root as HastRoot, ElementContent } from "hast";
import { alignValue, alignInlineCode, codeContentStart, type SpanMap } from "./textmap";
import { classifyUrl, resolveImage, type ImageContext } from "./urls";
import { ALIGN_RE, ALLOWED_TAGS, VOID_TAGS, decodeEntities, sanitizeStyle, tokenizeHtml } from "./html";

export interface Seg {
  node: Text;
  block: BlockRec;
  /** Source spans relative to block.base. */
  starts: Int32Array;
  ends: Int32Array;
}

export interface Anchor {
  el: HTMLElement;
  /** Lines relative to block.baseLine (0-based delta). */
  line: number;
  endLine: number;
}

export interface CheckboxRec {
  el: HTMLInputElement;
  block: BlockRec;
  /** Offset (relative to block.base) of the character between the brackets. */
  rel: number;
}

export interface BlockRec {
  key: string;
  el: HTMLElement | null;
  base: number;
  baseLine: number;
  len: number;
  segs: Seg[];
  anchors: Anchor[];
  checkboxes: CheckboxRec[];
  headings: HTMLElement[];
}

export interface RenderOptions extends ImageContext {}

interface Ctx {
  src: string;
  block: BlockRec;
  defs: Map<string, Definition>;
  opts: RenderOptions;
  tight: boolean;
}

const checkboxMap = new WeakMap<HTMLInputElement, CheckboxRec>();
const segByNode = new WeakMap<Text, Seg>();

export function checkboxRecord(el: HTMLInputElement): CheckboxRec | undefined {
  return checkboxMap.get(el);
}
export function segmentOf(node: Text): Seg | undefined {
  return segByNode.get(node);
}

function el<K extends keyof HTMLElementTagNameMap>(tag: K, cls?: string): HTMLElementTagNameMap[K] {
  const e = document.createElement(tag);
  if (cls) e.className = cls;
  return e;
}

function startOf(n: Nodes): number {
  return n.position?.start.offset ?? 0;
}
function endOf(n: Nodes): number {
  return n.position?.end.offset ?? startOf(n);
}

function addSeg(ctx: Ctx, parent: Node, value: string, map: SpanMap): void {
  if (!value) return;
  const t = document.createTextNode(value);
  const base = ctx.block.base;
  const starts = map.starts;
  const ends = map.ends;
  for (let i = 0; i < starts.length; i++) {
    starts[i] -= base;
    ends[i] -= base;
  }
  const seg: Seg = { node: t, block: ctx.block, starts, ends };
  ctx.block.segs.push(seg);
  segByNode.set(t, seg);
  parent.appendChild(t);
}

function anchor(ctx: Ctx, e: HTMLElement, n: Nodes): void {
  if (!n.position) return;
  ctx.block.anchors.push({ el: e, line: n.position.start.line - ctx.block.baseLine, endLine: n.position.end.line - ctx.block.baseLine });
}

function children(ctx: Ctx, n: Nodes, parent: Node): void {
  if ("children" in n) renderSeq(ctx, n.children as Nodes[], parent);
}

interface OpenEl {
  el: Node;
  name: string;
}

/**
 * Renders sibling nodes. Inline HTML in mdast is split into separate nodes
 * (`<span …>`, text, `</span>`), so open/close tags are matched with a stack across
 * siblings; Markdown nodes between them are rendered into the open element.
 */
function renderSeq(ctx: Ctx, nodes: Nodes[], parent: Node): void {
  if (!nodes.some((n) => n.type === "html")) {
    for (const c of nodes) renderNode(ctx, c, parent);
    return;
  }
  const stack: OpenEl[] = [{ el: parent, name: "" }];
  for (const c of nodes) {
    if (c.type === "html") applyHtml(ctx, c, stack);
    else renderNode(ctx, c, stack[stack.length - 1].el);
  }
}

function subMap(map: SpanMap, a: number, b: number): SpanMap {
  return { starts: map.starts.slice(a, b), ends: map.ends.slice(a, b) };
}

/** Processes one html node: allowed tags become elements, text keeps its source mapping. */
function applyHtml(ctx: Ctx, n: Html, stack: OpenEl[]): void {
  const v = n.value;
  const raw = alignValue(v, ctx.src, startOf(n), endOf(n), true);
  for (const t of tokenizeHtml(v)) {
    const cur = stack[stack.length - 1].el;
    if (t.kind === "comment") continue;
    if (t.kind === "text") {
      const text = decodeEntities(v.slice(t.start, t.end));
      if (!text) continue;
      addSeg(ctx, cur, text, alignValue(text, ctx.src, raw.starts[t.start], raw.ends[t.end - 1]));
      continue;
    }
    if (!ALLOWED_TAGS.has(t.name)) {
      // Not allowed (script, style, iframe, form, …): shown as inert text.
      const code = el("code", "raw-html");
      code.title = "Niedozwolony znacznik HTML (wyświetlany jako tekst)";
      addSeg(ctx, code, v.slice(t.start, t.end), subMap(raw, t.start, t.end));
      cur.appendChild(code);
      continue;
    }
    if (t.kind === "close") {
      for (let i = stack.length - 1; i > 0; i--) {
        if (stack[i].name === t.name) {
          stack.length = i;
          break;
        }
      }
      continue;
    }
    const e = safeElement(ctx, t.name, t.attrs);
    cur.appendChild(e);
    if (!VOID_TAGS.has(t.name) && !t.selfClose && e.nodeName.toLowerCase() === t.name) stack.push({ el: e, name: t.name });
  }
}

/** Creates an allowlisted element with sanitized attributes. */
function safeElement(ctx: Ctx, name: string, attrs: [string, string][]): HTMLElement {
  const allowed = ALLOWED_TAGS.get(name) ?? [];
  const get = (a: string) => attrs.find(([k]) => k === a)?.[1];
  if (name === "img") {
    const holder = document.createElement("span");
    renderImageUrl(ctx, holder, get("src") ?? "", get("alt") ?? "", get("title"));
    const img = holder.firstElementChild as HTMLElement;
    for (const dim of ["width", "height"]) {
      const val = get(dim);
      if (img instanceof HTMLImageElement && val && /^\d{1,4}%?$/.test(val)) img.style.setProperty(dim, /%$/.test(val) ? val : `${val}px`);
    }
    applyStyle(img, get("style"));
    return img;
  }
  const e = document.createElement(name);
  e.dataset.html = "1";
  for (const [k, val] of attrs) {
    if (!allowed.includes(k)) continue;
    switch (k) {
      case "title":
        e.title = val;
        break;
      case "style":
        applyStyle(e, val);
        break;
      case "align":
        if (ALIGN_RE.test(val)) e.style.textAlign = val.toLowerCase();
        break;
      case "dir":
        if (/^(ltr|rtl|auto)$/i.test(val)) e.dir = val.toLowerCase();
        break;
      case "lang":
        if (/^[a-zA-Z-]{1,20}$/.test(val)) e.lang = val;
        break;
      case "colspan":
      case "rowspan":
      case "start":
        if (/^\d{1,4}$/.test(val)) e.setAttribute(k, val);
        break;
      case "reversed":
      case "open":
        e.setAttribute(k, "");
        break;
      case "color":
        applyStyle(e, `color: ${val}`);
        break;
      case "href": {
        const kind = classifyUrl(val);
        e.setAttribute("href", "#");
        e.dataset.href = val;
        e.dataset.kind = kind;
        if (kind === "blocked") e.className = "link-blocked";
        if (!e.title) e.title = kind === "blocked" ? `Zablokowany adres: ${val}` : val;
        break;
      }
    }
  }
  return e;
}

function applyStyle(e: HTMLElement | null, style: string | undefined): void {
  if (!e || !style) return;
  for (const [p, val] of sanitizeStyle(style)) e.style.setProperty(p, val);
}

function renderLinkLike(ctx: Ctx, parent: Node, n: Link | LinkReference): void {
  let url = "";
  let title: string | null | undefined = null;
  if (n.type === "link") {
    url = n.url;
    title = n.title;
  } else {
    const d = ctx.defs.get(n.identifier.toLowerCase());
    url = d?.url ?? "";
    title = d?.title;
  }
  const kind = classifyUrl(url);
  const a = el("a", kind === "blocked" ? "link-blocked" : undefined);
  a.setAttribute("href", "#");
  a.dataset.href = url;
  a.dataset.kind = kind;
  a.title = kind === "blocked" ? `Zablokowany adres: ${url}` : title ? `${title}\n${url}` : url;
  children(ctx, n, a);
  parent.appendChild(a);
}

function renderImage(ctx: Ctx, parent: Node, n: Image | ImageReference): void {
  let url = "";
  const alt = n.alt ?? "";
  let title: string | null | undefined;
  if (n.type === "image") {
    url = n.url;
    title = n.title;
  } else {
    const d = ctx.defs.get(n.identifier.toLowerCase());
    url = d?.url ?? "";
    title = d?.title;
  }
  renderImageUrl(ctx, parent, url, alt, title);
}

function renderImageUrl(ctx: Ctx, parent: Node, url: string, alt: string, title: string | null | undefined): void {
  const r = resolveImage(url, ctx.opts);
  if (r.kind === "ok") {
    const img = el("img");
    img.alt = alt;
    if (title) img.title = title;
    img.decoding = "async";
    img.loading = "lazy";
    img.src = r.src;
    img.dataset.src = url;
    img.addEventListener("error", () => {
      // Local images may race the asset-root update after opening a file: retry once.
      if (r.src.startsWith("http://mdasset.localhost/") && !img.dataset.retried) {
        img.dataset.retried = "1";
        setTimeout(() => (img.src = r.src + "?r=1"), 400);
      } else img.classList.add("img-broken");
    });
    parent.appendChild(img);
    return;
  }
  const ph = el("span", "img-placeholder");
  ph.dataset.src = url;
  ph.dataset.kind = r.kind;
  const label = el("span", "img-label");
  label.textContent = r.kind === "remote" ? `Obraz zdalny: ${alt || url}` : r.kind === "unsaved" ? `Obraz lokalny (zapisz dokument): ${alt || url}` : `Zablokowany obraz: ${alt || url}`;
  ph.appendChild(label);
  if (r.kind === "remote") {
    const b = el("button", "img-load");
    b.type = "button";
    b.textContent = "Załaduj";
    b.dataset.remote = r.src;
    b.title = `Pobierz obraz z ${r.src}`;
    ph.appendChild(b);
  }
  parent.appendChild(ph);
}

function renderHast(ctx: Ctx, nodes: ElementContent[], parent: Node, code: string, map: SpanMap, pos: { i: number }): void {
  for (const h of nodes) {
    if (h.type === "text") {
      const len = h.value.length;
      const sub: SpanMap = { starts: map.starts.slice(pos.i, pos.i + len), ends: map.ends.slice(pos.i, pos.i + len) };
      addSeg(ctx, parent, code.slice(pos.i, pos.i + len), sub);
      pos.i += len;
    } else if (h.type === "element") {
      const span = el("span");
      const cls = h.properties?.className;
      if (Array.isArray(cls)) span.className = cls.filter((c) => typeof c === "string" && /^hljs-[\w-]+$/.test(c as string)).join(" ");
      renderHast(ctx, h.children as ElementContent[], span, code, map, pos);
      parent.appendChild(span);
    }
  }
}

function renderCode(ctx: Ctx, parent: Node, n: Code): void {
  const pre = el("pre");
  const code = el("code");
  if (n.lang) {
    code.className = `language-${n.lang.replace(/[^\w+#-]/g, "")}`;
    pre.dataset.lang = n.lang;
  }
  const s = startOf(n);
  const e = endOf(n);
  const cs = codeContentStart(ctx.src, s, e);
  const map = alignValue(n.value, ctx.src, cs, e, true);
  const hl = (n.data as any)?.hl as HastRoot | undefined;
  if (hl && hl.children) {
    renderHast(ctx, hl.children as ElementContent[], code, n.value, map, { i: 0 });
  } else {
    addSeg(ctx, code, n.value, map);
  }
  pre.appendChild(code);
  anchor(ctx, pre, n);
  parent.appendChild(pre);
}

function taskMarkerOffset(src: string, item: ListItem): number {
  const s = startOf(item);
  const lineEnd = src.indexOf("\n", s);
  const stop = lineEnd < 0 ? src.length : lineEnd;
  const m = /^(?:[-+*]|\d{1,9}[.)])[ \t]+\[([ xX])\]/.exec(src.slice(s, stop));
  if (!m) return -1;
  return s + m[0].length - 2;
}

function renderListItem(ctx: Ctx, parent: Node, n: ListItem, tight: boolean): void {
  const li = el("li");
  anchor(ctx, li, n);
  let checkbox: HTMLInputElement | null = null;
  if (typeof n.checked === "boolean") {
    li.className = "task-list-item";
    checkbox = el("input", "task-checkbox");
    checkbox.type = "checkbox";
    checkbox.checked = n.checked;
    checkbox.tabIndex = -1;
    const off = taskMarkerOffset(ctx.src, n);
    if (off >= 0) {
      const rec: CheckboxRec = { el: checkbox, block: ctx.block, rel: off - ctx.block.base };
      ctx.block.checkboxes.push(rec);
      checkboxMap.set(checkbox, rec);
    } else {
      checkbox.disabled = true;
    }
  }
  const inner: Ctx = { ...ctx, tight };
  let first = true;
  for (const c of n.children) {
    if (tight && c.type === "paragraph") {
      if (first && checkbox) li.appendChild(checkbox);
      const span = el("span", "li-p");
      children(inner, c, span);
      li.appendChild(span);
    } else {
      if (first && checkbox) li.appendChild(checkbox);
      renderNode(inner, c as Nodes, li);
    }
    first = false;
  }
  if (first && checkbox) li.appendChild(checkbox);
  parent.appendChild(li);
}

function renderTable(ctx: Ctx, parent: Node, n: Table): void {
  const wrap = el("div", "table-wrap");
  const table = el("table");
  const align = n.align ?? [];
  n.children.forEach((row, ri) => {
    const tr = el("tr");
    anchor(ctx, tr, row);
    row.children.forEach((cell, ci) => {
      const td = el(ri === 0 ? "th" : "td");
      const a = align[ci];
      if (a) td.style.textAlign = a;
      children(ctx, cell, td);
      tr.appendChild(td);
    });
    if (ri === 0) {
      const thead = el("thead");
      thead.appendChild(tr);
      table.appendChild(thead);
    } else {
      let tbody = table.querySelector("tbody");
      if (!tbody) {
        tbody = el("tbody");
        table.appendChild(tbody);
      }
      tbody.appendChild(tr);
    }
  });
  wrap.appendChild(table);
  anchor(ctx, wrap, n);
  parent.appendChild(wrap);
}

/** Block-level HTML: rendered (sanitized) into its own wrapper element. */
function renderHtml(ctx: Ctx, parent: Node, n: Html): void {
  if (/^\s*<!--[\s\S]*-->\s*$/.test(n.value)) return; // comments are not shown
  const wrap = el("div", "html-block");
  applyHtml(ctx, n, [{ el: wrap, name: "" }]);
  const visible = (wrap.textContent ?? "").trim() || wrap.querySelector("img, hr, br, .img-placeholder");
  if (!visible) return;
  anchor(ctx, wrap, n);
  parent.appendChild(wrap);
}

function renderNode(ctx: Ctx, n: Nodes, parent: Node): void {
  switch (n.type) {
    case "paragraph": {
      const p = el("p");
      anchor(ctx, p, n);
      children(ctx, n, p);
      parent.appendChild(p);
      return;
    }
    case "heading": {
      const h = el(`h${n.depth}` as "h1");
      anchor(ctx, h, n);
      ctx.block.headings.push(h);
      children(ctx, n, h);
      parent.appendChild(h);
      return;
    }
    case "thematicBreak": {
      const hr = el("hr");
      anchor(ctx, hr, n);
      parent.appendChild(hr);
      return;
    }
    case "blockquote": {
      const q = el("blockquote");
      anchor(ctx, q, n);
      children(ctx, n, q);
      parent.appendChild(q);
      return;
    }
    case "list": {
      const l = n.ordered ? el("ol") : el("ul");
      if (n.ordered && n.start != null && n.start !== 1) (l as HTMLOListElement).start = n.start;
      if (n.children.some((c) => typeof c.checked === "boolean")) l.classList.add("contains-task-list");
      const tight = !n.spread && !n.children.some((c) => c.spread);
      for (const c of n.children) renderListItem(ctx, l, c, tight);
      parent.appendChild(l);
      return;
    }
    case "listItem":
      renderListItem(ctx, parent, n, false);
      return;
    case "code":
      renderCode(ctx, parent, n);
      return;
    case "html":
      renderHtml(ctx, parent, n);
      return;
    case "table":
      renderTable(ctx, parent, n);
      return;
    case "text":
      addSeg(ctx, parent, n.value, alignValue(n.value, ctx.src, startOf(n), endOf(n)));
      return;
    case "emphasis": {
      const e = el("em");
      children(ctx, n, e);
      parent.appendChild(e);
      return;
    }
    case "strong": {
      const e = el("strong");
      children(ctx, n, e);
      parent.appendChild(e);
      return;
    }
    case "delete": {
      const e = el("del");
      children(ctx, n, e);
      parent.appendChild(e);
      return;
    }
    case "inlineCode": {
      const c = el("code");
      addSeg(ctx, c, n.value, alignInlineCode(n.value, ctx.src, startOf(n), endOf(n)));
      parent.appendChild(c);
      return;
    }
    case "break":
      parent.appendChild(el("br"));
      return;
    case "link":
    case "linkReference":
      renderLinkLike(ctx, parent, n);
      return;
    case "image":
    case "imageReference":
      renderImage(ctx, parent, n);
      return;
    case "definition":
      return;
    case "footnoteReference": {
      const sup = el("sup", "fn-ref");
      const a = el("a");
      a.setAttribute("href", "#");
      a.dataset.href = `#fn-${n.identifier}`;
      a.dataset.kind = "anchor";
      a.textContent = `[${n.label ?? n.identifier}]`;
      sup.appendChild(a);
      parent.appendChild(sup);
      return;
    }
    case "footnoteDefinition": {
      const d = el("div", "footnote");
      d.id = `fn-${(n as FootnoteDefinition).identifier}`;
      anchor(ctx, d, n);
      const lab = el("span", "fn-label");
      lab.textContent = `[${n.label ?? n.identifier}]`;
      d.appendChild(lab);
      children(ctx, n, d);
      parent.appendChild(d);
      return;
    }
    case "yaml": {
      const pre = el("pre", "frontmatter");
      const s = startOf(n);
      const cs = ctx.src.indexOf("\n", s) + 1;
      addSeg(ctx, pre, n.value, alignValue(n.value, ctx.src, cs, endOf(n), true));
      anchor(ctx, pre, n);
      parent.appendChild(pre);
      return;
    }
    default:
      if ("children" in n) children(ctx, n, parent);
      else if ("value" in n && typeof (n as any).value === "string") {
        addSeg(ctx, parent, (n as any).value, alignValue((n as any).value, ctx.src, startOf(n), endOf(n)));
      }
  }
}

function collectDefs(tree: Root): Map<string, Definition> {
  const defs = new Map<string, Definition>();
  const walk = (n: Nodes) => {
    if (n.type === "definition") {
      const id = n.identifier.toLowerCase();
      if (!defs.has(id)) defs.set(id, n);
    }
    if ("children" in n) for (const c of n.children) walk(c as Nodes);
  };
  walk(tree);
  return defs;
}

function usesRefs(n: Nodes): boolean {
  if (n.type === "linkReference" || n.type === "imageReference") return true;
  if ("children" in n) return n.children.some((c) => usesRefs(c as Nodes));
  return false;
}

function slugify(text: string): string {
  return text
    .toLowerCase()
    .trim()
    .replace(/[^\p{L}\p{N}\s_-]/gu, "")
    .replace(/\s+/g, "-");
}

/** Rendered preview document with source mapping information. */
export class PreviewDoc {
  readonly root: HTMLElement;
  blocks: BlockRec[] = [];
  headings: HTMLElement[] = [];
  private segsCache: Seg[] | null = null;
  private contextKey = "";

  constructor(root: HTMLElement) {
    this.root = root;
  }

  clear(): void {
    this.root.textContent = "";
    this.blocks = [];
    this.headings = [];
    this.segsCache = null;
    this.contextKey = "";
  }

  render(tree: Root, src: string, opts: RenderOptions): void {
    const ctxKey = `${opts.docDir ?? ""}|${[...(opts.allowedRemote ?? [])].join("\n")}`;
    if (ctxKey !== this.contextKey) {
      this.clear();
      this.contextKey = ctxKey;
    }
    const defs = collectDefs(tree);
    let defsKey: string | null = null;
    const pool = new Map<string, BlockRec[]>();
    for (const b of this.blocks) {
      const list = pool.get(b.key);
      if (list) list.push(b);
      else pool.set(b.key, [b]);
    }
    const next: BlockRec[] = [];
    for (const child of tree.children as RootContent[]) {
      const s = startOf(child);
      const e = endOf(child);
      let key = `${child.type}\u0000${src.slice(s, e)}`;
      if (usesRefs(child)) {
        defsKey ??= [...defs.values()].map((d) => `${d.identifier}\u0001${d.url}\u0001${d.title ?? ""}`).join("\u0002");
        key += `\u0000${defsKey}`;
      }
      const reused = pool.get(key)?.shift();
      const line = child.position?.start.line ?? 1;
      if (reused) {
        reused.base = s;
        reused.baseLine = line;
        next.push(reused);
        continue;
      }
      const rec: BlockRec = { key, el: null, base: s, baseLine: line, len: e - s, segs: [], anchors: [], checkboxes: [], headings: [] };
      const frag = document.createElement("div");
      renderNode({ src, block: rec, defs, opts, tight: false }, child as Nodes, frag);
      if (frag.childNodes.length === 1 && frag.firstChild instanceof HTMLElement) rec.el = frag.firstChild;
      else if (frag.childNodes.length > 1) {
        frag.className = "md-block";
        rec.el = frag;
      }
      next.push(rec);
    }
    // Remove blocks that were not reused.
    for (const list of pool.values()) for (const b of list) b.el?.remove();
    // Reconcile DOM order with minimal moves.
    let cursor: ChildNode | null = this.root.firstChild;
    for (const b of next) {
      if (!b.el) continue;
      if (b.el === cursor) cursor = cursor.nextSibling;
      else this.root.insertBefore(b.el, cursor);
    }
    while (cursor) {
      const nx = cursor.nextSibling;
      cursor.remove();
      cursor = nx;
    }
    this.blocks = next;
    this.segsCache = null;
    // Heading ids (document-wide de-duplication).
    this.headings = [];
    const used = new Map<string, number>();
    for (const b of next) {
      for (const h of b.headings) {
        let id = slugify(h.textContent ?? "") || "sekcja";
        const n = used.get(id) ?? 0;
        used.set(id, n + 1);
        if (n > 0) id = `${id}-${n}`;
        h.id = id;
        this.headings.push(h);
      }
    }
  }

  /** All text segments in document order. */
  segments(): Seg[] {
    if (!this.segsCache) {
      const out: Seg[] = [];
      for (const b of this.blocks) for (const s of b.segs) out.push(s);
      this.segsCache = out;
    }
    return this.segsCache;
  }

  /** Blocks overlapping the source range [a, b). */
  blocksInRange(a: number, b: number): BlockRec[] {
    const bl = this.blocks;
    let lo = 0;
    let hi = bl.length;
    while (lo < hi) {
      const mid = (lo + hi) >> 1;
      if (bl[mid].base + bl[mid].len <= a) lo = mid + 1;
      else hi = mid;
    }
    const out: BlockRec[] = [];
    for (let i = lo; i < bl.length && bl[i].base < b; i++) out.push(bl[i]);
    // Zero-length selections inside a block.
    if (out.length === 0 && lo < bl.length && bl[lo].base <= a) out.push(bl[lo]);
    return out;
  }
}
