// Markdown formatting commands. All of them are CodeMirror state commands, produce one
// transaction (one undo step) and keep a sensible selection afterwards.
import { EditorSelection, EditorState, type ChangeSpec, type SelectionRange, type StateCommand, type Text, type Transaction } from "@codemirror/state";
import { ensureSyntaxTree } from "@codemirror/language";
import type { SyntaxNode } from "@lezer/common";

type Dispatch = (tr: Transaction) => void;

function tree(state: EditorState, upto: number) {
  return ensureSyntaxTree(state, upto, 200);
}

function findAncestor(state: EditorState, from: number, to: number, names: string[]): SyntaxNode | null {
  const t = tree(state, to);
  if (!t) return null;
  for (const side of [1, -1] as const) {
    let n: SyntaxNode | null = t.resolveInner(from, side);
    while (n) {
      if (names.includes(n.name) && n.from <= from && n.to >= to) return n;
      n = n.parent;
    }
  }
  return null;
}

const INLINE: Record<string, { node: string; mark: string }> = {
  "**": { node: "StrongEmphasis", mark: "EmphasisMark" },
  "*": { node: "Emphasis", mark: "EmphasisMark" },
  "~~": { node: "Strikethrough", mark: "StrikethroughMark" },
  "`": { node: "InlineCode", mark: "CodeMark" },
};

/** Removes the opening and closing marks of an inline node. */
function unwrapChanges(node: SyntaxNode, markName: string): ChangeSpec[] {
  const marks: SyntaxNode[] = [];
  for (let c = node.firstChild; c; c = c.nextSibling) if (c.name === markName) marks.push(c);
  if (marks.length >= 2) {
    const a = marks[0];
    const b = marks[marks.length - 1];
    return [
      { from: a.from, to: a.to },
      { from: b.from, to: b.to },
    ];
  }
  return [];
}

/** Toggles inline formatting (bold, italic, strikethrough, inline code). */
export function toggleInline(marker: "**" | "*" | "~~" | "`"): StateCommand {
  return ({ state, dispatch }) => {
    const info = INLINE[marker];
    const spec = state.changeByRange((range) => {
      // 1. Inside existing formatting of this kind → remove it.
      const node = findAncestor(state, range.from, range.to, [info.node]);
      if (node) {
        const changes = unwrapChanges(node, info.mark);
        if (changes.length) {
          const cs = state.changes(changes);
          return { changes: cs, range: EditorSelection.range(cs.mapPos(range.anchor, -1), cs.mapPos(range.head, -1)) };
        }
      }
      if (range.empty) {
        // 2. Cursor between an empty pair "**|**" → remove the pair.
        const m = marker.length;
        if (state.sliceDoc(range.from - m, range.from) === marker && state.sliceDoc(range.from, range.from + m) === marker) {
          return { changes: { from: range.from - m, to: range.from + m }, range: EditorSelection.cursor(range.from - m) };
        }
        // 3. Insert an empty pair and put the cursor inside.
        return { changes: { from: range.from, insert: marker + marker }, range: EditorSelection.cursor(range.from + m) };
      }
      const text = state.sliceDoc(range.from, range.to);
      const m = marker.length;
      // 4. Selected text includes the markers ("**abc**") → strip them.
      if (text.length > 2 * m && text.startsWith(marker) && text.endsWith(marker) && !(marker === "*" && text.startsWith("**") && !text.startsWith("***"))) {
        const inner = text.slice(m, text.length - m);
        return { changes: { from: range.from, to: range.to, insert: inner }, range: EditorSelection.range(range.from, range.from + inner.length) };
      }
      // 5. Wrap each non-empty line of the selection; markers hug the text.
      const changes: ChangeSpec[] = [];
      let first = -1;
      let last = -1;
      let pos = range.from;
      for (const part of text.split("\n")) {
        const lead = part.length - part.trimStart().length;
        const trail = part.length - part.trimEnd().length;
        if (part.trim().length > 0) {
          const s = pos + lead;
          const e = pos + part.length - trail;
          let mk: string = marker;
          if (marker === "`" && part.includes("`")) mk = "``";
          const pad = mk.length > 1 && marker === "`" ? " " : "";
          changes.push({ from: s, insert: mk + pad }, { from: e, insert: pad + mk });
          if (first < 0) first = s;
          last = e;
        }
        pos += part.length + 1;
      }
      if (!changes.length) return { range };
      const cs = state.changes(changes);
      return { changes: cs, range: EditorSelection.range(cs.mapPos(first, 1), cs.mapPos(last, -1)) };
    });
    dispatch(state.update(spec, { scrollIntoView: true, userEvent: "input.format" }));
    return true;
  };
}

/** Lines touched by the selection ranges (deduplicated, ordered). */
function selectedLines(state: EditorState): { from: number; to: number; text: string; number: number }[] {
  const seen = new Set<number>();
  const out: { from: number; to: number; text: string; number: number }[] = [];
  for (const r of state.selection.ranges) {
    const startLine = state.doc.lineAt(r.from).number;
    let endLine = state.doc.lineAt(r.to).number;
    // A selection ending at column 0 of the next line does not include that line.
    if (!r.empty && endLine > startLine && state.doc.line(endLine).from === r.to) endLine--;
    for (let n = startLine; n <= endLine; n++) {
      if (seen.has(n)) continue;
      seen.add(n);
      const l = state.doc.line(n);
      out.push({ from: l.from, to: l.to, text: l.text, number: n });
    }
  }
  return out.sort((a, b) => a.number - b.number);
}

function finishLineCommand(state: EditorState, dispatch: Dispatch, changes: ChangeSpec[]): boolean {
  if (!changes.length) return false;
  const cs = state.changes(changes);
  const selection = EditorSelection.create(
    state.selection.ranges.map((r) => mapRangeForLineEdit(r, cs.mapPos(r.anchor, 1), cs.mapPos(r.head, 1))),
    state.selection.mainIndex,
  );
  dispatch(state.update({ changes: cs, selection, scrollIntoView: true, userEvent: "input.format" }));
  return true;
}

function mapRangeForLineEdit(r: SelectionRange, anchor: number, head: number): SelectionRange {
  return r.empty ? EditorSelection.cursor(head) : EditorSelection.range(anchor, head);
}

const QUOTE_PREFIX = /^(\s{0,3}(?:>\s?)*)/;
const HEADING = /^(\s{0,3})(#{1,6})(?:[ \t]+|$)/;

/** Sets (or removes when already at that level) ATX heading level on selected lines. */
export function setHeading(level: number): StateCommand {
  return ({ state, dispatch }) => {
    const lines = selectedLines(state).filter((l, _i, arr) => arr.length === 1 || l.text.trim().length > 0);
    const t = tree(state, state.doc.length);
    const allSame = lines.every((l) => {
      const m = HEADING.exec(l.text.slice(QUOTE_PREFIX.exec(l.text)![0].length));
      return m && m[2].length === level;
    });
    const changes: ChangeSpec[] = [];
    for (const l of lines) {
      const prefix = QUOTE_PREFIX.exec(l.text)![0];
      const body = l.text.slice(prefix.length);
      const m = HEADING.exec(body);
      const start = l.from + prefix.length;
      const lm = m ? null : LIST_RE.exec(body);
      const removeLen = m ? m[0].length : lm && !allSame ? lm[0].length : body.length - body.trimStart().length;
      const insert = allSame ? "" : `${"#".repeat(level)} `;
      changes.push({ from: start, to: start + removeLen, insert });
      // Setext heading: drop the underline when converting to ATX.
      if (t && !allSame) {
        const node = t.resolveInner(l.from, 1);
        for (let n: SyntaxNode | null = node; n; n = n.parent) {
          if ((n.name === "SetextHeading1" || n.name === "SetextHeading2") && n.from >= l.from - prefix.length) {
            const underline = state.doc.lineAt(n.to);
            if (underline.number > l.number) changes.push({ from: state.doc.line(underline.number - 1).to, to: underline.to });
            break;
          }
        }
      }
    }
    return finishLineCommand(state, dispatch, changes);
  };
}

type ListKind = "bullet" | "ordered" | "task";
const LIST_RE = /^(\s*)(?:([-+*])|(\d{1,9})([.)]))[ \t]+(\[[ xX]\][ \t]+)?/;

function lineListKind(body: string): ListKind | null {
  const m = LIST_RE.exec(body);
  if (!m) return null;
  if (m[5]) return "task";
  return m[2] ? "bullet" : "ordered";
}

/** Converts selected lines to a list of the given kind, or removes list markup if all lines already are. */
export function toggleList(kind: ListKind): StateCommand {
  return ({ state, dispatch }) => {
    const all = selectedLines(state);
    const lines = all.length === 1 ? all : all.filter((l) => l.text.trim().length > 0);
    const allKind = lines.every((l) => lineListKind(l.text.slice(QUOTE_PREFIX.exec(l.text)![0].length)) === kind);
    const counters = new Map<number, number>();
    const changes: ChangeSpec[] = [];
    for (const l of lines) {
      const prefix = QUOTE_PREFIX.exec(l.text)![0];
      const body = l.text.slice(prefix.length);
      const m = LIST_RE.exec(body);
      const indent = m ? m[1] : /^\s*/.exec(body)![0];
      const start = l.from + prefix.length;
      const oldLen = m ? m[0].length : indent.length;
      let insert = indent;
      if (!allKind) {
        if (kind === "bullet") insert += "- ";
        else if (kind === "task") insert += m?.[5] ? `- ${m[5].trimEnd()} ` : "- [ ] ";
        else {
          const n = (counters.get(indent.length) ?? 0) + 1;
          counters.set(indent.length, n);
          insert += `${n}. `;
        }
      }
      changes.push({ from: start, to: start + oldLen, insert });
    }
    return finishLineCommand(state, dispatch, changes);
  };
}

/** Adds a blockquote level to selected lines, or removes one if all lines are quoted. */
export const toggleQuote: StateCommand = ({ state, dispatch }) => {
  const lines = selectedLines(state);
  const nonEmpty = lines.filter((l) => l.text.trim().length > 0);
  const allQuoted = (nonEmpty.length ? nonEmpty : lines).every((l) => /^\s{0,3}>/.test(l.text));
  const changes: ChangeSpec[] = [];
  for (const l of lines) {
    if (allQuoted) {
      const m = /^(\s{0,3})>( ?)/.exec(l.text);
      if (m) changes.push({ from: l.from + m[1].length, to: l.from + m[0].length });
    } else {
      changes.push({ from: l.from, insert: l.text.trim().length ? "> " : ">" });
    }
  }
  return finishLineCommand(state, dispatch, changes);
};

/** Inserts a fenced code block (optionally with a language) or wraps the selected lines. */
export function insertCodeBlock(lang: string, state: EditorState, dispatch: Dispatch): boolean {
  const safeLang = lang.replace(/[`\s]/g, "");
  const r = state.selection.main;
  const existing = findAncestor(state, r.from, r.to, ["FencedCode"]);
  if (existing) {
    // Toggle off: remove the fence lines, keep the content.
    const first = state.doc.lineAt(existing.from);
    const last = state.doc.lineAt(existing.to);
    const changes: ChangeSpec[] = [{ from: first.from, to: Math.min(first.to + 1, state.doc.length) }];
    if (last.number > first.number && /^\s*(`{3,}|~{3,})\s*$/.test(last.text)) changes.push({ from: Math.max(last.from - 1, first.to), to: last.to });
    return finishLineCommand(state, dispatch, changes);
  }
  const doc = state.doc;
  const fence = "```";
  if (r.empty) {
    const line = doc.lineAt(r.from);
    const before = line.text.trim().length ? "\n\n" : needsBlankBefore(doc, line.number) ? "\n" : "";
    const at = line.text.trim().length ? line.to : line.from;
    const after = needsBlankAfter(doc, line.number) ? "\n" : "";
    const insert = `${before}${fence}${safeLang}\n\n${fence}${after}`;
    const to = line.text.trim().length ? line.to : line.to;
    const cursor = at + before.length + fence.length + safeLang.length + 1;
    dispatch(state.update({ changes: { from: at, to, insert }, selection: EditorSelection.cursor(cursor), scrollIntoView: true, userEvent: "input.format" }));
    return true;
  }
  const first = doc.lineAt(r.from);
  let lastLine = doc.lineAt(r.to);
  if (lastLine.number > first.number && lastLine.from === r.to) lastLine = doc.line(lastLine.number - 1);
  const body = doc.sliceString(first.from, lastLine.to);
  const longest = Math.max(2, ...(body.match(/`+/g) ?? []).map((s) => s.length));
  const f = "`".repeat(Math.max(3, longest + 1));
  const before = needsBlankBefore(doc, first.number) ? "\n" : "";
  const after = needsBlankAfter(doc, lastLine.number) ? "\n" : "";
  const insert = `${before}${f}${safeLang}\n${body}\n${f}${after}`;
  const start = first.from + before.length + f.length + safeLang.length + 1;
  dispatch(
    state.update({
      changes: { from: first.from, to: lastLine.to, insert },
      selection: EditorSelection.range(start, start + body.length),
      scrollIntoView: true,
      userEvent: "input.format",
    }),
  );
  return true;
}

function needsBlankBefore(doc: Text, lineNo: number): boolean {
  return lineNo > 1 && doc.line(lineNo - 1).text.trim().length > 0;
}
function needsBlankAfter(doc: Text, lineNo: number): boolean {
  return lineNo < doc.lines && doc.line(lineNo + 1).text.trim().length > 0;
}

/** Inserts a thematic break on its own paragraph so it can't become a Setext underline. */
export const insertHorizontalRule: StateCommand = ({ state, dispatch }) => {
  const doc = state.doc;
  const line = doc.lineAt(state.selection.main.head);
  let from: number;
  let to: number;
  let insert: string;
  let lineNo: number;
  if (line.text.trim().length === 0) {
    from = line.from;
    to = line.to;
    lineNo = line.number;
    insert = `${needsBlankBefore(doc, lineNo) ? "\n" : ""}---\n`;
  } else {
    from = to = line.to;
    lineNo = line.number;
    insert = "\n\n---\n";
  }
  const nextBlank = lineNo < doc.lines ? doc.line(lineNo + 1).text.trim().length === 0 : false;
  if (lineNo < doc.lines && !nextBlank) insert += "\n";
  const cursor = from + insert.length - (lineNo < doc.lines && !nextBlank ? 1 : 0);
  dispatch(state.update({ changes: { from, to, insert }, selection: EditorSelection.cursor(Math.min(cursor, from + insert.length)), scrollIntoView: true, userEvent: "input.format" }));
  return true;
};

export interface LinkInfo {
  text: string;
  url: string;
  from: number;
  to: number;
}

/** Initial values for the link dialog based on the selection / link under the cursor. */
export function linkContext(state: EditorState): LinkInfo {
  const r = state.selection.main;
  const node = findAncestor(state, r.from, r.to, ["Link"]);
  if (node) {
    const src = state.sliceDoc(node.from, node.to);
    const m = /^\[([\s\S]*)\]\(\s*<?([^>\s)]*)>?(?:\s+"[^"]*")?\s*\)$/.exec(src);
    if (m) return { text: m[1], url: m[2], from: node.from, to: node.to };
  }
  const sel = state.sliceDoc(r.from, r.to);
  if (/^(https?:\/\/|mailto:|www\.)\S+$/i.test(sel.trim())) return { text: "", url: sel.trim(), from: r.from, to: r.to };
  return { text: sel, url: "", from: r.from, to: r.to };
}

export function formatLinkUrl(url: string): string {
  const u = url.trim();
  return /[\s()<>]/.test(u) ? `<${u.replace(/[<>]/g, encodeURIComponent)}>` : u;
}

export function insertLink(state: EditorState, dispatch: Dispatch, info: LinkInfo, text: string, url: string): void {
  const label = (text || url).replace(/([\[\]])/g, "\\$1");
  const insert = `[${label}](${formatLinkUrl(url)})`;
  const labelStart = info.from + 1;
  dispatch(
    state.update({
      changes: { from: info.from, to: info.to, insert },
      selection: text ? EditorSelection.range(labelStart, labelStart + label.length) : EditorSelection.cursor(info.from + insert.length),
      scrollIntoView: true,
      userEvent: "input.format",
    }),
  );
}

/**
 * Toggles the task marker at `offset` (the character between the brackets) if the source
 * still has a task marker there; returns false when the position is stale.
 */
export function toggleTaskAt(state: EditorState, dispatch: Dispatch, offset: number): boolean {
  if (offset < 1 || offset + 1 >= state.doc.length + 1) return false;
  const around = state.sliceDoc(offset - 1, offset + 2);
  if (!/^\[[ xX]\]$/.test(around)) return false;
  const line = state.doc.lineAt(offset);
  const before = state.sliceDoc(line.from, offset - 1);
  if (!/^\s*(?:>\s?)*\s*(?:[-+*]|\d{1,9}[.)])[ \t]+$/.test(before)) return false;
  const cur = state.sliceDoc(offset, offset + 1);
  dispatch(state.update({ changes: { from: offset, to: offset + 1, insert: cur === " " ? "x" : " " }, userEvent: "input.toggleTask" }));
  return true;
}
