/// <reference lib="webworker" />
// Parses Markdown off the main thread so typing stays fluid even for large documents.
import { parseMarkdown } from "./parse";

export interface RenderRequest {
  seq: number;
  docId: string;
  revision: number;
  text: string;
}

self.onmessage = (ev: MessageEvent<RenderRequest>) => {
  const { seq, docId, revision, text } = ev.data;
  const t0 = performance.now();
  try {
    const highlight = text.length < 2_000_000;
    const { tree, outline } = parseMarkdown(text, highlight);
    self.postMessage({ ok: true, seq, docId, revision, tree, outline, ms: performance.now() - t0 });
  } catch (e) {
    self.postMessage({ ok: false, seq, docId, revision, error: e instanceof Error ? e.message : String(e), ms: performance.now() - t0 });
  }
};
