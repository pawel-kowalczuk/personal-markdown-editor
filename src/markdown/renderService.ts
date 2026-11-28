// Schedules parsing for the active document and drops results for other documents.
// Small documents are parsed almost immediately (coalescing a burst of keystrokes);
// large ones are throttled adaptively based on the measured parse time.
// Parsing runs in a Web Worker; if the worker cannot start, it falls back to the main
// thread so the preview keeps working.
import type { Root } from "mdast";
import type { OutlineItem } from "./parse";
import type { RenderRequest } from "./worker";

export interface RenderResult {
  docId: string;
  revision: number;
  text: string;
  tree: Root;
  outline: OutlineItem[];
  parseMs: number;
}

type Handler = (r: RenderResult) => void;
type ErrorHandler = (docId: string, message: string) => void;

export class RenderService {
  private worker: Worker | null = null;
  private fallback = false;
  private workerOk = false;
  private seq = 0;
  private inFlight: { seq: number; req: RenderRequest } | null = null;
  private pending: RenderRequest | null = null;
  private timer: number | undefined;
  private lastMs = 10;
  private lastLen = 0;
  private wanted: { docId: string; revision: number } | null = null;
  private texts = new Map<number, string>();

  constructor(
    private onResult: Handler,
    private onError: ErrorHandler,
  ) {
    try {
      this.worker = new Worker(new URL("./worker.ts", import.meta.url), { type: "module" });
      this.worker.onmessage = (ev) => {
        this.workerOk = true;
        this.handle(ev.data);
      };
      this.worker.onerror = (ev) => {
        ev.preventDefault();
        const retry = this.inFlight?.req;
        this.inFlight = null;
        if (!this.workerOk) {
          // The worker could not start: switch to main-thread parsing permanently.
          this.fallback = true;
          this.worker?.terminate();
          this.worker = null;
          if (retry && !this.pending) this.pending = retry;
        } else if (this.wanted) {
          this.onError(this.wanted.docId, ev.message || "Błąd parsera");
        }
        this.pump();
      };
    } catch {
      this.fallback = true;
    }
  }

  /** Requests a render; `immediate` skips the debounce (tab switch, reload). */
  request(docId: string, revision: number, getText: () => string, immediate = false): void {
    this.wanted = { docId, revision };
    clearTimeout(this.timer);
    const len = this.lastLen;
    const delay = immediate ? 0 : len < 60_000 ? 16 : Math.min(600, Math.max(80, this.lastMs * 1.5));
    this.timer = window.setTimeout(() => {
      this.pending = { seq: ++this.seq, docId, revision, text: getText() };
      this.pump();
    }, delay);
  }

  private pump(): void {
    if (this.inFlight || !this.pending) return;
    const req = this.pending;
    this.pending = null;
    this.inFlight = { seq: req.seq, req };
    this.texts.set(req.seq, req.text);
    this.lastLen = req.text.length;
    if (this.fallback || !this.worker) {
      void this.parseInline(req);
      return;
    }
    this.worker.postMessage(req);
  }

  private async parseInline(req: RenderRequest): Promise<void> {
    const { parseMarkdown } = await import("./parse");
    const t0 = performance.now();
    try {
      const { tree, outline } = parseMarkdown(req.text, req.text.length < 2_000_000);
      this.handle({ ok: true, seq: req.seq, docId: req.docId, revision: req.revision, tree, outline, ms: performance.now() - t0 });
    } catch (e) {
      this.handle({ ok: false, seq: req.seq, docId: req.docId, revision: req.revision, error: e instanceof Error ? e.message : String(e), ms: performance.now() - t0 });
    }
  }

  private handle(msg: any): void {
    const text = this.texts.get(msg.seq) ?? "";
    this.texts.delete(msg.seq);
    this.inFlight = null;
    this.lastMs = msg.ms ?? this.lastMs;
    const w = this.wanted;
    // Only results for the document currently shown are delivered. Older revisions of it
    // are shown while typing continues; the preview tracks which revision it displays and
    // uses the source mapping only when it matches the editor.
    if (w && msg.docId === w.docId) {
      if (msg.ok) this.onResult({ docId: msg.docId, revision: msg.revision, text, tree: msg.tree, outline: msg.outline, parseMs: msg.ms });
      else this.onError(msg.docId, msg.error);
    }
    this.pump();
  }

  get usingWorker(): boolean {
    return !this.fallback && this.worker !== null;
  }

  dispose(): void {
    clearTimeout(this.timer);
    this.worker?.terminate();
  }
}
