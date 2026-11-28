// Scroll synchronisation based on source positions of rendered blocks.
//
// The preview's block elements (paragraphs, headings, list items, table rows, code…)
// carry their source line ranges. They form a monotonic piecewise-linear map
// source line ⇄ preview y, so differences in rendered height are respected.
//
// Loop/fight prevention: only the pane the user is interacting with (wheel, pointer,
// keyboard) drives synchronisation; scroll events of the other pane, which result from
// programmatic scrolling, are ignored. Mapping is invalidated whenever the document
// changes and rebuilt after the next render.

import type { EditorView } from "@codemirror/view";
import type { PreviewDoc } from "../markdown/render";

export interface ScrollMap {
  lines: Float64Array;
  ys: Float64Array;
}

/** Builds the line→y map from rendered anchors. */
export function buildScrollMap(doc: PreviewDoc, container: HTMLElement, totalLines: number): ScrollMap {
  const cTop = container.getBoundingClientRect().top - container.scrollTop;
  const pts: [number, number][] = [[1, 0]];
  for (const b of doc.blocks) {
    for (const a of b.anchors) {
      if (!a.el.isConnected) continue;
      const r = a.el.getBoundingClientRect();
      if (r.height === 0 && r.width === 0) continue;
      const top = r.top - cTop;
      pts.push([b.baseLine + a.line, top]);
      pts.push([b.baseLine + a.endLine + 1, top + r.height]);
    }
  }
  pts.push([totalLines + 1, Math.max(container.scrollHeight, 1)]);
  pts.sort((p, q) => p[0] - q[0] || p[1] - q[1]);
  const lines: number[] = [];
  const ys: number[] = [];
  for (const [l, y] of pts) {
    const n = lines.length;
    if (n === 0) {
      lines.push(l);
      ys.push(y);
      continue;
    }
    if (l === lines[n - 1]) {
      // keep the smallest y for a line (outer element top)
      if (y < ys[n - 1] && (n < 2 || y >= ys[n - 2])) ys[n - 1] = y;
      continue;
    }
    if (y < ys[n - 1]) continue; // keep monotonic
    lines.push(l);
    ys.push(y);
  }
  return { lines: Float64Array.from(lines), ys: Float64Array.from(ys) };
}

function interp(xs: Float64Array, ys: Float64Array, x: number): number {
  const n = xs.length;
  if (n === 0) return 0;
  if (x <= xs[0]) return ys[0];
  if (x >= xs[n - 1]) return ys[n - 1];
  let lo = 0;
  let hi = n - 1;
  while (hi - lo > 1) {
    const m = (lo + hi) >> 1;
    if (xs[m] <= x) lo = m;
    else hi = m;
  }
  const dx = xs[hi] - xs[lo];
  return dx === 0 ? ys[lo] : ys[lo] + ((x - xs[lo]) / dx) * (ys[hi] - ys[lo]);
}

export function lineToY(m: ScrollMap, line: number): number {
  return interp(m.lines, m.ys, line);
}
export function yToLine(m: ScrollMap, y: number): number {
  return interp(m.ys, m.lines, y);
}

/** Fractional 1-based source line at the top of the editor viewport. */
export function editorTopLine(view: EditorView): number {
  const h = Math.max(0, view.scrollDOM.scrollTop - view.documentPadding.top);
  const block = view.lineBlockAtHeight(h);
  const line = view.state.doc.lineAt(block.from).number;
  const frac = block.height > 0 ? Math.min(1, Math.max(0, (h - block.top) / block.height)) : 0;
  return line + frac;
}

export function editorScrollTopForLine(view: EditorView, line: number): number {
  const doc = view.state.doc;
  const ln = Math.min(doc.lines, Math.max(1, Math.floor(line)));
  const frac = Math.min(1, Math.max(0, line - ln));
  const block = view.lineBlockAt(doc.line(ln).from);
  return block.top + frac * block.height + view.documentPadding.top;
}

type Pane = "editor" | "preview";

export class ScrollSync {
  enabled = true;
  driver: Pane | null = null;
  private map: ScrollMap | null = null;
  private raf = 0;
  private cleanup: (() => void)[] = [];

  constructor(
    private getView: () => EditorView | null,
    private preview: HTMLElement,
  ) {}

  attach(editorScroller: HTMLElement): void {
    this.detach();
    const mark = (p: Pane) => () => (this.driver = p);
    for (const [elm, p] of [
      [editorScroller, "editor"],
      [this.preview, "preview"],
    ] as const) {
      for (const ev of ["wheel", "pointerdown", "keydown", "touchstart"]) {
        const h = mark(p);
        elm.addEventListener(ev, h, { passive: true, capture: true });
        this.cleanup.push(() => elm.removeEventListener(ev, h, { capture: true } as any));
      }
    }
    const onEditorScroll = () => this.onScroll("editor");
    const onPreviewScroll = () => this.onScroll("preview");
    editorScroller.addEventListener("scroll", onEditorScroll, { passive: true });
    this.preview.addEventListener("scroll", onPreviewScroll, { passive: true });
    this.cleanup.push(() => editorScroller.removeEventListener("scroll", onEditorScroll));
    this.cleanup.push(() => this.preview.removeEventListener("scroll", onPreviewScroll));
  }

  detach(): void {
    for (const c of this.cleanup) c();
    this.cleanup = [];
    cancelAnimationFrame(this.raf);
  }

  setMap(m: ScrollMap | null): void {
    this.map = m;
  }
  invalidate(): void {
    this.map = null;
  }
  hasMap(): boolean {
    return this.map !== null;
  }

  private onScroll(p: Pane): void {
    if (!this.enabled || this.driver !== p || !this.map) return;
    cancelAnimationFrame(this.raf);
    this.raf = requestAnimationFrame(() => this.syncFrom(p));
  }

  /** Aligns the other pane to `from`. */
  syncFrom(from: Pane): void {
    const view = this.getView();
    const m = this.map;
    if (!view || !m || !this.enabled) return;
    const es = view.scrollDOM;
    const pv = this.preview;
    if (from === "editor") {
      let y: number;
      if (es.scrollTop <= 0) y = 0;
      else if (es.scrollTop + es.clientHeight >= es.scrollHeight - 2) y = pv.scrollHeight;
      else y = lineToY(m, editorTopLine(view));
      if (Math.abs(pv.scrollTop - y) > 1) pv.scrollTop = y;
    } else {
      let top: number;
      if (pv.scrollTop <= 0) top = 0;
      else if (pv.scrollTop + pv.clientHeight >= pv.scrollHeight - 2) top = es.scrollHeight;
      else top = editorScrollTopForLine(view, yToLine(m, pv.scrollTop));
      if (Math.abs(es.scrollTop - top) > 1) es.scrollTop = top;
    }
  }
}
