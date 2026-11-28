// Safe subset of raw HTML in Markdown documents.
//
// HTML from documents is never parsed by the browser (no innerHTML). It is tokenized here
// and rebuilt by the renderer with document.createElement for an allowlist of harmless
// formatting tags; attributes are allowlisted per tag, `style` is reduced to a set of
// visual CSS properties (no url(), no positioning), links and images go through the same
// URL policy as Markdown links/images. Anything else (script, style, iframe, forms, …) is
// shown as inert text.

import { decodeNamedCharacterReference } from "decode-named-character-reference";

export interface HtmlTok {
  kind: "open" | "close" | "text" | "comment";
  name: string;
  attrs: [string, string][];
  selfClose: boolean;
  /** Offsets in the tokenized string. */
  start: number;
  end: number;
}

const TAG_RE = /<(\/?)([a-zA-Z][a-zA-Z0-9-]*)((?:\s+[^\s"'>\/=]+(?:\s*=\s*(?:"[^"]*"|'[^']*'|[^\s"'=<>`]+))?)*)\s*(\/?)>/y;
const ATTR_RE = /([^\s"'>\/=]+)(?:\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s"'=<>`]+)))?/g;

export function tokenizeHtml(v: string): HtmlTok[] {
  const out: HtmlTok[] = [];
  let p = 0;
  let textStart = -1;
  const flushText = (end: number) => {
    if (textStart >= 0 && end > textStart) out.push({ kind: "text", name: "", attrs: [], selfClose: false, start: textStart, end });
    textStart = -1;
  };
  while (p < v.length) {
    if (v.charCodeAt(p) === 60 /* < */) {
      if (v.startsWith("<!--", p)) {
        const e = v.indexOf("-->", p + 4);
        const end = e < 0 ? v.length : e + 3;
        flushText(p);
        out.push({ kind: "comment", name: "", attrs: [], selfClose: false, start: p, end });
        p = end;
        continue;
      }
      TAG_RE.lastIndex = p;
      const m = TAG_RE.exec(v);
      if (m) {
        flushText(p);
        const attrs: [string, string][] = [];
        if (!m[1]) {
          ATTR_RE.lastIndex = 0;
          let a: RegExpExecArray | null;
          while ((a = ATTR_RE.exec(m[3]))) attrs.push([a[1].toLowerCase(), decodeEntities(a[2] ?? a[3] ?? a[4] ?? "")]);
        }
        out.push({ kind: m[1] ? "close" : "open", name: m[2].toLowerCase(), attrs, selfClose: !!m[4], start: p, end: p + m[0].length });
        p += m[0].length;
        continue;
      }
    }
    if (textStart < 0) textStart = p;
    p++;
  }
  flushText(v.length);
  return out;
}

export function decodeEntities(s: string): string {
  if (s.indexOf("&") < 0) return s;
  return s.replace(/&(#[0-9]{1,7}|#[xX][0-9a-fA-F]{1,6}|[A-Za-z][A-Za-z0-9]{1,31});/g, (all, body: string) => {
    if (body[0] === "#") {
      const hex = body[1] === "x" || body[1] === "X";
      let cp = parseInt(hex ? body.slice(2) : body.slice(1), hex ? 16 : 10);
      if (!cp || cp > 0x10ffff || (cp >= 0xd800 && cp <= 0xdfff)) cp = 0xfffd;
      return String.fromCodePoint(cp);
    }
    const d = decodeNamedCharacterReference(body);
    return d === false ? all : d;
  });
}

const COMMON = ["title", "style", "dir", "lang"];
const ALIGNABLE = [...COMMON, "align"];

/** Allowed tags → allowed attributes. */
export const ALLOWED_TAGS = new Map<string, string[]>([
  ...["span", "b", "strong", "i", "em", "u", "s", "strike", "del", "ins", "mark", "small", "big", "sub", "sup", "kbd", "code", "samp", "var", "abbr", "cite", "q", "dfn", "time", "bdi", "bdo", "wbr", "br"].map((t) => [t, COMMON] as [string, string[]]),
  ...["div", "p", "h1", "h2", "h3", "h4", "h5", "h6", "center", "blockquote", "pre", "figure", "figcaption", "dl", "dt", "dd", "ul", "li", "caption", "thead", "tbody", "tfoot", "tr", "summary", "hr", "section", "article", "aside", "header", "footer", "nav", "address"].map(
    (t) => [t, ALIGNABLE] as [string, string[]],
  ),
  ["ol", [...COMMON, "start", "reversed"]],
  ["table", [...ALIGNABLE]],
  ["td", [...ALIGNABLE, "colspan", "rowspan"]],
  ["th", [...ALIGNABLE, "colspan", "rowspan"]],
  ["details", [...COMMON, "open"]],
  ["font", [...COMMON, "color"]],
  ["a", [...COMMON, "href"]],
  ["img", [...COMMON, "src", "alt", "width", "height"]],
]);

export const VOID_TAGS = new Set(["br", "hr", "img", "wbr"]);

const CSS_PROPS = new Set([
  "color", "background-color", "background", "opacity",
  "font-weight", "font-style", "font-size", "font-family", "font-variant",
  "text-decoration", "text-decoration-line", "text-decoration-color", "text-decoration-style", "text-decoration-thickness",
  "text-align", "text-transform", "text-indent", "letter-spacing", "word-spacing", "line-height", "vertical-align", "white-space",
  "border", "border-top", "border-right", "border-bottom", "border-left", "border-color", "border-style", "border-width", "border-radius", "border-collapse", "border-spacing",
  "padding", "padding-top", "padding-right", "padding-bottom", "padding-left",
  "margin", "margin-top", "margin-right", "margin-bottom", "margin-left",
  "width", "min-width", "max-width", "height", "min-height", "max-height",
  "display", "float", "clear", "list-style-type",
]);

const FORBIDDEN_VALUE = /url\s*\(|image\s*\(|image-set|expression|javascript:|vbscript:|@import|\\|[<>{}]|behavior|binding|var\s*\(|attr\s*\(|env\s*\(/i;
const DISPLAY_OK = /^(inline|block|inline-block|none|list-item|table|table-row|table-cell)$/i;

/** Returns the safe declarations of a `style` attribute. */
export function sanitizeStyle(style: string): [string, string][] {
  const out: [string, string][] = [];
  for (const decl of style.split(";")) {
    const i = decl.indexOf(":");
    if (i < 0) continue;
    const prop = decl.slice(0, i).trim().toLowerCase();
    const value = decl.slice(i + 1).replace(/!\s*important\s*$/i, "").trim();
    if (!CSS_PROPS.has(prop) || !value || value.length > 200 || FORBIDDEN_VALUE.test(value)) continue;
    if (prop === "display" && !DISPLAY_OK.test(value)) continue;
    if (prop === "float" && !/^(left|right|none)$/i.test(value)) continue;
    out.push([prop, value]);
  }
  return out;
}

export const ALIGN_RE = /^(left|right|center|justify)$/i;
