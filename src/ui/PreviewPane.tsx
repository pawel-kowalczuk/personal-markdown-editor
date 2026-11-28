import { useEffect, useRef } from "react";
import { EditorView } from "@codemirror/view";
import { EditorSelection } from "@codemirror/state";
import { openUrl, revealItemInDir } from "@tauri-apps/plugin-opener";
import { writeText } from "@tauri-apps/plugin-clipboard-manager";
import { PreviewDoc, checkboxRecord } from "../markdown/render";
import { RenderService, type RenderResult } from "../markdown/renderService";
import { getView, onActivate, onDocChange, onSelectionChange, runtime, shownDocId } from "../docs/runtime";
import { getApp, setApp, toast, useApp, docMeta } from "../state/store";
import { domToSource, sourceToDom, toDomRanges } from "../sync/selectionMap";
import { ScrollSync, buildScrollMap, editorTopLine, yToLine } from "../sync/scrollSync";
import { setSyncHighlight, syncHighlightField } from "../editor/setup";
import { toggleTaskAt } from "../editor/commands";
import { openFile } from "../docs/documents";
import { basename, dirname, resolveLocalPath } from "../markdown/urls";
import { registerPreviewNavigator, syncSuppressed } from "../app/nav";
import { api } from "../lib/api";
import { useContextMenu } from "./Menu";

/** Remote images the user explicitly allowed during this session. */
const allowedRemote = new Set<string>();

interface Shown {
  docId: string | null;
  revision: number;
  /** True right after a tab switch until the first render positions the preview. */
  fresh: boolean;
}

/** Exposed for diagnostics and automated tests (see app/testHooks.ts). */
export const previewState: { doc: PreviewDoc | null; shown: Shown; lastRenderMs: number; lastParseMs: number } = {
  doc: null,
  shown: { docId: null, revision: -1, fresh: true },
  lastRenderMs: 0,
  lastParseMs: 0,
};

const HL_NAME = "md-sync";

function clearPreviewHighlight(): void {
  (CSS as any).highlights?.delete(HL_NAME);
}

function currentRevision(): number {
  const id = shownDocId();
  return id ? runtime.get(id)?.revision ?? -1 : -1;
}

function mappingCurrent(): boolean {
  const s = previewState.shown;
  return s.docId !== null && s.docId === shownDocId() && s.revision === currentRevision();
}

/** Editor selection → highlighted ranges in the preview. */
export function syncEditorSelectionToPreview(): void {
  const doc = previewState.doc;
  const view = getView();
  clearPreviewHighlight();
  if (!doc || !view || !getApp().settings.sync.selection || !mappingCurrent()) return;
  const ranges = view.state.selection.ranges.filter((r) => !r.empty);
  if (!ranges.length) return;
  const parts = ranges.flatMap((r) => sourceToDom(doc, r.from, r.to));
  if (!parts.length) return;
  const Hl = (window as any).Highlight;
  if (Hl && (CSS as any).highlights) (CSS as any).highlights.set(HL_NAME, new Hl(...toDomRanges(parts)));
}

export function PreviewPane({ style }: { style: React.CSSProperties }) {
  const scrollRef = useRef<HTMLDivElement>(null);
  const mdRef = useRef<HTMLDivElement>(null);
  const hasDoc = useApp((s) => s.activeId !== null);
  const renderError = useApp((s) => s.renderError);
  const syncScrollOn = useApp((s) => s.settings.sync.scroll && s.settings.layout.editor && s.settings.layout.preview);
  const syncSelOn = useApp((s) => s.settings.sync.selection);
  const ctx = useContextMenu();
  const syncRef = useRef<ScrollSync | null>(null);

  useEffect(() => {
    const scroller = scrollRef.current!;
    const md = mdRef.current!;
    const pdoc = new PreviewDoc(md);
    previewState.doc = pdoc;
    const sync = new ScrollSync(getView, scroller);
    syncRef.current = sync;
    const view = getView();
    if (view) sync.attach(view.scrollDOM);

    let mapTimer: number | undefined;
    const rebuildMap = () => {
      clearTimeout(mapTimer);
      mapTimer = window.setTimeout(() => {
        const v = getView();
        if (!v || !mappingCurrent()) return;
        sync.setMap(buildScrollMap(pdoc, scroller, v.state.doc.lines));
      }, 60);
    };

    const updateActiveHeading = () => {
      const outline = getApp().outline;
      if (!outline.length) {
        if (getApp().activeHeading !== -1) setApp({ activeHeading: -1 });
        return;
      }
      let line = 1;
      const v = getView();
      const l = getApp().settings.layout;
      if (v && l.editor) line = editorTopLine(v) + 0.5;
      else if (sync.hasMap()) line = yToLine((sync as any).map, scroller.scrollTop) + 0.5;
      let idx = -1;
      for (let i = 0; i < outline.length && outline[i].line <= line; i++) idx = i;
      if (idx !== getApp().activeHeading) setApp({ activeHeading: idx });
    };
    let headRaf = 0;
    const onAnyScroll = () => {
      cancelAnimationFrame(headRaf);
      headRaf = requestAnimationFrame(updateActiveHeading);
      const id = shownDocId();
      const rt = id ? runtime.get(id) : null;
      if (rt && previewState.shown.docId === id) rt.previewScrollTop = scroller.scrollTop;
    };
    scroller.addEventListener("scroll", onAnyScroll, { passive: true });
    view?.scrollDOM.addEventListener("scroll", onAnyScroll, { passive: true });

    const apply = (r: RenderResult) => {
      if (r.docId !== shownDocId()) return;
      const meta = docMeta(r.docId);
      const t0 = performance.now();
      const wasFresh = previewState.shown.docId !== r.docId || previewState.shown.fresh;
      try {
        pdoc.render(r.tree, r.text, { docDir: meta?.path ? dirname(meta.path) : null, allowedRemote });
      } catch (e) {
        setApp({ renderError: `Błąd renderowania: ${e instanceof Error ? e.message : String(e)}` });
        return;
      }
      previewState.lastRenderMs = performance.now() - t0;
      previewState.lastParseMs = r.parseMs;
      previewState.shown = { docId: r.docId, revision: r.revision, fresh: false };
      setApp({ outline: r.outline, renderError: null });
      const v = getView();
      if (v && mappingCurrent()) {
        sync.setMap(buildScrollMap(pdoc, scroller, v.state.doc.lines));
        if (wasFresh) {
          const rt = runtime.get(r.docId);
          if (getApp().settings.sync.scroll && getApp().settings.layout.editor) sync.syncFrom("editor");
          else scroller.scrollTop = rt?.previewScrollTop ?? 0;
        } else if (sync.enabled && !syncSuppressed()) {
          sync.syncFrom(sync.driver === "preview" ? "preview" : "editor");
        }
      }
      syncEditorSelectionToPreview();
      updateActiveHeading();
    };

    const service = new RenderService(apply, (docId, msg) => {
      if (docId === shownDocId()) setApp({ renderError: `Błąd renderowania: ${msg}` });
    });

    const requestFor = (id: string, immediate: boolean) => {
      const rt = runtime.get(id);
      if (!rt) return;
      service.request(id, rt.revision, () => getView()?.state.doc.toString() ?? "", immediate);
    };

    const offChange = onDocChange((id) => {
      if (id !== shownDocId()) return;
      sync.invalidate();
      clearPreviewHighlight();
      requestFor(id, false);
    });
    const offActivate = onActivate((id) => {
      sync.invalidate();
      clearPreviewHighlight();
      previewState.shown = { ...previewState.shown, fresh: true };
      if (previewState.shown.docId !== id) {
        pdoc.clear();
        previewState.shown = { docId: null, revision: -1, fresh: true };
        setApp({ outline: [], activeHeading: -1 });
      }
      requestFor(id, true);
    });
    // True while this pane itself changes the editor selection (preview → editor sync).
    let fromPreview = false;
    const offSel = onSelectionChange(() => {
      const v = getView();
      // Any new editor selection (mouse, keyboard, search, commands) replaces the
      // highlight that came from an earlier preview selection.
      if (v && !fromPreview && v.state.field(syncHighlightField).size) v.dispatch({ effects: setSyncHighlight.of(null) });
      syncEditorSelectionToPreview();
    });

    // Preview → editor selection.
    const onSelChange = () => {
      const sel = document.getSelection();
      const v = getView();
      if (!v) return;
      if (!sel || sel.rangeCount === 0) {
        if (v.state.field(syncHighlightField).size) v.dispatch({ effects: setSyncHighlight.of(null) });
        return;
      }
      const r = sel.getRangeAt(0);
      if (!md.contains(r.commonAncestorContainer)) return;
      // A new selection (or click) in the preview replaces the previous selection in both
      // panes: the editor's own selection is collapsed and old highlights are removed.
      if (!getApp().settings.sync.selection) return;
      clearPreviewHighlight();
      const src = mappingCurrent() && !r.collapsed ? domToSource(pdoc, r) : null;
      const main = v.state.selection.main;
      const effects = [setSyncHighlight.of(src)];
      if (src && !v.visibleRanges.some((x) => src.from >= x.from && src.from <= x.to)) effects.push(EditorView.scrollIntoView(src.from, { y: "center" }) as any);
      const collapseTo = src ? src.from : main.head;
      const needSel = !main.empty || (src !== null && main.head !== collapseTo);
      if (!needSel && !src && !v.state.field(syncHighlightField).size) return;
      // A focused editor would write its (collapsed) selection into the DOM and erase the
      // preview selection: the preview is the active pane now, so it takes the focus.
      const handover = v.hasFocus && !r.collapsed;
      const saved = handover ? r.cloneRange() : null;
      if (v.hasFocus) scroller.focus({ preventScroll: true });
      fromPreview = true;
      try {
        v.dispatch({ ...(needSel ? { selection: EditorSelection.cursor(collapseTo) } : {}), effects });
      } finally {
        fromPreview = false;
      }
      // During the focus handover the editor may still reset the document selection in
      // its own selectionchange handling; restore the user's preview selection if that
      // happened while the preview kept the focus.
      if (saved) {
        requestAnimationFrame(() => {
          const now = document.getSelection();
          if (!now || document.activeElement !== scroller) return;
          const inPreview = now.rangeCount > 0 && md.contains(now.getRangeAt(0).commonAncestorContainer) && !now.isCollapsed;
          if (!inPreview && saved.startContainer.isConnected) {
            now.removeAllRanges();
            now.addRange(saved);
          }
        });
      }
    };
    document.addEventListener("selectionchange", onSelChange);

    // Re-layout (images loading, width changes) invalidates the scroll map.
    const ro = new ResizeObserver(() => rebuildMap());
    ro.observe(md);
    ro.observe(scroller);

    registerPreviewNavigator((index) => {
      const h = pdoc.headings[index];
      if (!h) return;
      const top = h.getBoundingClientRect().top - scroller.getBoundingClientRect().top + scroller.scrollTop - 8;
      sync.driver = null;
      scroller.scrollTop = top;
    });

    const onRerender = () => {
      const cur = shownDocId();
      if (cur) requestFor(cur, true);
    };
    window.addEventListener("mde-rerender", onRerender);
    const id = shownDocId();
    if (id) requestFor(id, true);

    return () => {
      offChange();
      offActivate();
      offSel();
      document.removeEventListener("selectionchange", onSelChange);
      window.removeEventListener("mde-rerender", onRerender);
      scroller.removeEventListener("scroll", onAnyScroll);
      ro.disconnect();
      sync.detach();
      service.dispose();
      registerPreviewNavigator(null);
      previewState.doc = null;
    };
  }, []);

  useEffect(() => {
    if (syncRef.current) {
      syncRef.current.enabled = syncScrollOn;
      if (syncScrollOn) syncRef.current.syncFrom("editor");
    }
  }, [syncScrollOn]);

  useEffect(() => {
    if (syncSelOn) syncEditorSelectionToPreview();
    else {
      clearPreviewHighlight();
      getView()?.dispatch({ effects: setSyncHighlight.of(null) });
    }
  }, [syncSelOn]);

  const onClick = async (e: React.MouseEvent) => {
    const target = e.target as HTMLElement;
    if (target instanceof HTMLInputElement && target.classList.contains("task-checkbox")) {
      e.preventDefault();
      const rec = checkboxRecord(target);
      const v = getView();
      if (!rec || !v) return;
      if (!mappingCurrent()) {
        toast("Podgląd jest aktualizowany – spróbuj ponownie.");
        return;
      }
      const ok = toggleTaskAt(v.state, (tr) => v.dispatch(tr), rec.block.base + rec.rel);
      if (!ok) toast("Nie można zmienić pola – dokument zmienił się w tym miejscu.", "error");
      return;
    }
    const loadBtn = target.closest<HTMLButtonElement>(".img-load");
    if (loadBtn) {
      e.preventDefault();
      allowedRemote.add(loadBtn.dataset.remote!);
      window.dispatchEvent(new Event("mde-rerender"));
      return;
    }
    const a = target.closest<HTMLAnchorElement>("a");
    if (!a || !mdRef.current?.contains(a)) return;
    e.preventDefault();
    const href = a.dataset.href ?? "";
    const kind = a.dataset.kind;
    if (kind === "external" || kind === "mailto") {
      const url = href.startsWith("//") ? `https:${href}` : href;
      try {
        await openUrl(url);
      } catch {
        toast("Nie można otworzyć adresu w przeglądarce.", "error");
      }
    } else if (kind === "anchor") {
      const id = decodeURIComponent(href.slice(1));
      const el = mdRef.current.querySelector(`[id="${CSS.escape(id)}"]`) ?? mdRef.current.querySelector(`[id="${CSS.escape(id.toLowerCase())}"]`);
      el?.scrollIntoView({ block: "start" });
    } else if (kind === "local") {
      const meta = docMeta(getApp().activeId);
      const p = resolveLocalPath(href, meta?.path ? dirname(meta.path) : null);
      if (!p) {
        toast("Zapisz dokument, aby otwierać linki względne.");
        return;
      }
      const k = await api.pathKind(p);
      if (k === "file" && /\.(md|markdown|mdown|mkd|mdx|txt)$/i.test(p)) await openFile(p);
      else if (k !== "none") await revealItemInDir(p);
      else toast(`Nie znaleziono: ${basename(p)}`, "error");
    } else {
      toast("Zablokowano niebezpieczny adres.", "error");
    }
  };

  return (
    <div className="preview-pane" style={style}>
      {renderError && <div className="render-error">{renderError}</div>}
      <div
        className="preview-scroll"
        ref={scrollRef}
        tabIndex={0}
        aria-label="Podgląd dokumentu"
        onKeyDown={(e) => {
          if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "a") {
            e.preventDefault();
            const sel = document.getSelection();
            if (sel && mdRef.current) sel.selectAllChildren(mdRef.current);
          }
          if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "c") {
            const t = document.getSelection()?.toString();
            if (t) {
              e.preventDefault();
              void writeText(t);
            }
          }
        }}
        onContextMenu={(e) => {
          const t = document.getSelection()?.toString() ?? "";
          ctx.open(e, [
            { type: "action", label: "Kopiuj", shortcut: "Ctrl+C", run: () => writeText(t), disabled: !t },
            {
              type: "action",
              label: "Zaznacz wszystko",
              shortcut: "Ctrl+A",
              run: () => mdRef.current && document.getSelection()?.selectAllChildren(mdRef.current),
            },
          ]);
        }}
      >
        <div className="md" ref={mdRef} onClick={onClick} style={{ display: hasDoc ? undefined : "none" }} />
      </div>
      {ctx.node}
    </div>
  );
}
