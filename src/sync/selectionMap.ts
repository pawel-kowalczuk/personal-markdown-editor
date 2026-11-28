// Character-level mapping between source ranges (editor) and DOM ranges (preview).
//
// Editor → preview: every rendered unit whose source span intersects the selection is
// highlighted; markup characters (`**`, `#`, `[`, `](url)`) have no rendered unit, so a
// selection made only of markup highlights nothing.
// Preview → editor: the source range runs from the source start of the first selected
// rendered unit to the source end of the last one (deterministic, direction-independent).

import type { PreviewDoc, Seg } from "../markdown/render";
import { segmentOf } from "../markdown/render";

export interface TextRangePart {
  node: Text;
  start: number;
  end: number;
}

function firstIdx(ends: Int32Array, rel: number): number {
  // first i with ends[i] > rel
  let lo = 0;
  let hi = ends.length;
  while (lo < hi) {
    const m = (lo + hi) >> 1;
    if (ends[m] > rel) hi = m;
    else lo = m + 1;
  }
  return lo;
}

function lastIdxExclusive(starts: Int32Array, rel: number): number {
  // number of i with starts[i] < rel  (starts is non-decreasing)
  let lo = 0;
  let hi = starts.length;
  while (lo < hi) {
    const m = (lo + hi) >> 1;
    if (starts[m] < rel) lo = m + 1;
    else hi = m;
  }
  return lo;
}

/** Rendered text pieces corresponding to source range [from, to). */
export function sourceToDom(doc: PreviewDoc, from: number, to: number): TextRangePart[] {
  const a = Math.min(from, to);
  const b = Math.max(from, to);
  const out: TextRangePart[] = [];
  if (a === b) return out;
  for (const block of doc.blocksInRange(a, b)) {
    const ra = a - block.base;
    const rb = b - block.base;
    for (const seg of block.segs) {
      const n = seg.starts.length;
      if (n === 0) continue;
      if (seg.ends[n - 1] <= ra || seg.starts[0] >= rb) continue;
      let i = firstIdx(seg.ends, ra);
      let j = lastIdxExclusive(seg.starts, rb);
      // Drop zero-width units at the edges (unmapped characters).
      while (i < j && seg.starts[i] === seg.ends[i]) i++;
      while (j > i && seg.starts[j - 1] === seg.ends[j - 1]) j--;
      if (i < j) {
        // Never split a surrogate pair.
        if (i > 0 && isLowSurrogate(seg.node.data.charCodeAt(i))) i--;
        if (j < n && isLowSurrogate(seg.node.data.charCodeAt(j))) j++;
        out.push({ node: seg.node, start: i, end: j });
      }
    }
  }
  return out;
}

function isLowSurrogate(c: number): boolean {
  return c >= 0xdc00 && c <= 0xdfff;
}

/** Source range for a DOM range inside the preview, or null when it covers no document text. */
export function domToSource(doc: PreviewDoc, range: Range): { from: number; to: number } | null {
  const segs = doc.segments();
  if (segs.length === 0 || range.collapsed) return null;
  // Binary search: first segment whose end is not before the range start.
  let lo = 0;
  let hi = segs.length;
  while (lo < hi) {
    const m = (lo + hi) >> 1;
    const t = segs[m].node;
    let before: boolean;
    try {
      before = t.isConnected ? range.comparePoint(t, t.data.length) < 0 : true;
    } catch {
      before = true;
    }
    if (before) lo = m + 1;
    else hi = m;
  }
  let from = Infinity;
  let to = -Infinity;
  for (let k = lo; k < segs.length; k++) {
    const seg = segs[k];
    const t = seg.node;
    if (!t.isConnected) continue;
    let after: boolean;
    try {
      after = range.comparePoint(t, 0) > 0;
    } catch {
      after = true;
    }
    if (after) break;
    const len = t.data.length;
    let s = 0;
    let e = len;
    if (range.startContainer === t) s = range.startOffset;
    else if (range.comparePoint(t, 0) < 0) s = startInside(range, t);
    if (range.endContainer === t) e = range.endOffset;
    if (s >= e) continue;
    from = Math.min(from, unitStart(seg, s, e));
    to = Math.max(to, unitEnd(seg, s, e));
  }
  if (from === Infinity || to <= from) return null;
  return { from, to };
}

function startInside(range: Range, t: Text): number {
  // Range starts inside this node at some element boundary; find first offset in range.
  for (let i = 0; i <= t.data.length; i++) {
    if (range.comparePoint(t, i) >= 0) return i;
  }
  return t.data.length;
}

function unitStart(seg: Seg, s: number, e: number): number {
  // Prefer the first unit with a real (non-zero-width) span.
  for (let i = s; i < e; i++) if (seg.ends[i] > seg.starts[i]) return seg.block.base + seg.starts[i];
  return seg.block.base + seg.starts[s];
}

function unitEnd(seg: Seg, s: number, e: number): number {
  for (let i = e - 1; i >= s; i--) if (seg.ends[i] > seg.starts[i]) return seg.block.base + seg.ends[i];
  return seg.block.base + seg.ends[e - 1];
}

/** Maps a DOM point (e.g. a click) to a source offset, or null. */
export function domPointToSource(node: Node, offset: number): number | null {
  if (node.nodeType === Node.TEXT_NODE) {
    const seg = segmentOf(node as Text);
    if (!seg) return null;
    const i = Math.min(offset, seg.starts.length - 1);
    if (i < 0) return null;
    return seg.block.base + (offset >= seg.starts.length ? seg.ends[i] : seg.starts[i]);
  }
  return null;
}

/** Builds DOM Range objects for highlighting. */
export function toDomRanges(parts: TextRangePart[]): Range[] {
  return parts.map((p) => {
    const r = document.createRange();
    r.setStart(p.node, p.start);
    r.setEnd(p.node, p.end);
    return r;
  });
}

/** Plain text of mapped parts (used by tests and diagnostics). */
export function partsText(parts: TextRangePart[]): string {
  return parts.map((p) => p.node.data.slice(p.start, p.end)).join("|");
}
