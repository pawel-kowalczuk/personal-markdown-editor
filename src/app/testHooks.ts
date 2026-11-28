// Inspection API for automated end-to-end tests. Installed only when the app is started
// with MDE_TEST=1 (checked in Rust); it adds no Tauri permissions and does not exist in
// normal use.
import { EditorSelection } from "@codemirror/state";
import { getView, runtime } from "../docs/runtime";
import { getApp } from "../state/store";
import { runCommand } from "./commands";
import { previewState } from "../ui/PreviewPane";
import { syncSuppressed } from "./nav";
import { enableTestSaveDialog, openFile, openFolder, saveDoc, testSaveDialogAnswers } from "../docs/documents";
import { syncHighlightField } from "../editor/setup";

declare global {
  interface Window {
    __MDE__?: Record<string, unknown>;
  }
}

function findInPreview(text: string, nth: number): Range | null {
  const root = previewState.doc?.root;
  if (!root) return null;
  const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT);
  const nodes: Text[] = [];
  const starts: number[] = [];
  let all = "";
  while (walker.nextNode()) {
    const t = walker.currentNode as Text;
    nodes.push(t);
    starts.push(all.length);
    all += t.data;
  }
  let idx = -1;
  for (let k = 0; k <= nth; k++) {
    idx = all.indexOf(text, idx + 1);
    if (idx < 0) return null;
  }
  const loc = (pos: number, end: boolean): [Text, number] => {
    for (let i = nodes.length - 1; i >= 0; i--) if (starts[i] < pos || (starts[i] === pos && !end)) return [nodes[i], pos - starts[i]];
    return [nodes[0], 0];
  };
  const r = document.createRange();
  const [sn, so] = loc(idx, false);
  const [en, eo] = loc(idx + text.length, true);
  r.setStart(sn, so);
  r.setEnd(en, eo);
  return r;
}

export function installTestHooks(): void {
  enableTestSaveDialog();
  window.__MDE__ = {
    state: () => {
      const s = getApp();
      return {
        docs: s.docs.map((d) => ({ ...d })),
        activeId: s.activeId,
        workspace: s.workspace,
        outline: s.outline,
        activeHeading: s.activeHeading,
        stats: s.stats,
        dialogs: s.dialogs.map((d) => ({ title: d.title, message: d.message, buttons: d.buttons.map((b) => b.id) })),
        settings: s.settings,
        renderError: s.renderError,
        recoveryOpen: s.recoveryOpen,
        recoveryEntries: s.recoveryEntries.map((e) => ({ id: e.entry.id, name: e.entry.name, status: e.status })),
      };
    },
    text: () => getView()?.state.doc.toString() ?? null,
    revision: () => {
      const id = getApp().activeId;
      return id ? runtime.get(id)?.revision ?? -1 : -1;
    },
    rendered: () => ({ docId: previewState.shown.docId, revision: previewState.shown.revision, renderMs: previewState.lastRenderMs, parseMs: previewState.lastParseMs }),
    selection: () => {
      const v = getView();
      if (!v) return null;
      const r = v.state.selection.main;
      return { anchor: r.anchor, head: r.head, from: r.from, to: r.to, hasFocus: v.hasFocus };
    },
    setSelection: (anchor: number, head: number, focus = true) => {
      const v = getView();
      if (!v) return false;
      if (focus) v.focus();
      v.dispatch({ selection: EditorSelection.single(anchor, head), scrollIntoView: true });
      return true;
    },
    typeText: (text: string) => {
      const v = getView();
      if (!v) return false;
      v.dispatch(v.state.replaceSelection(text), { userEvent: "input.type", scrollIntoView: true });
      return true;
    },
    run: (id: string) => runCommand(id),
    previewHighlight: () => {
      const h = (CSS as any).highlights?.get("md-sync");
      if (!h) return [];
      return [...h].map((r: Range) => r.toString());
    },
    selectInPreview: (text: string, nth = 0, backwards = false) => {
      const r = findInPreview(text, nth);
      if (!r) return false;
      const sel = document.getSelection()!;
      sel.removeAllRanges();
      if (backwards) {
        sel.setBaseAndExtent(r.endContainer, r.endOffset, r.startContainer, r.startOffset);
      } else sel.addRange(r);
      return true;
    },
    clearPreviewSelection: () => document.getSelection()?.removeAllRanges(),
    editorSyncHighlight: () => {
      const v = getView();
      if (!v) return null;
      const set = v.state.field(syncHighlightField);
      const out: { from: number; to: number; text: string }[] = [];
      set.between(0, v.state.doc.length, (from, to) => {
        out.push({ from, to, text: v.state.sliceDoc(from, to) });
      });
      return out;
    },
    clickCheckbox: (n: number) => {
      const boxes = previewState.doc?.root.querySelectorAll<HTMLInputElement>("input.task-checkbox");
      const b = boxes?.[n];
      if (!b) return false;
      b.click();
      return true;
    },
    previewText: () => previewState.doc?.root.innerText ?? "",
    previewHtml: () => previewState.doc?.root.innerHTML ?? "",
    scrollInfo: () => {
      const v = getView();
      const pv = previewState.doc?.root.parentElement;
      return { editorTop: v?.scrollDOM.scrollTop, editorHeight: v?.scrollDOM.scrollHeight, previewTop: pv?.scrollTop, previewHeight: pv?.scrollHeight, suppressed: syncSuppressed() };
    },
    openFile: (p: string) => openFile(p),
    openFolder: (p: string) => openFolder(p),
    /** Queues the answer of the next Save As dialog (path or null = cancel). */
    queueSaveDialog: (answer: string | null) => {
      testSaveDialogAnswers.push(answer);
      return true;
    },
    saveAs: () => {
      const id = getApp().activeId;
      return id ? saveDoc(id, { as: true }) : false;
    },
    save: () => {
      const id = getApp().activeId;
      return id ? saveDoc(id) : false;
    },
    answerDialog: (button: string, values?: Record<string, string>) => {
      const ds = getApp().dialogs;
      const d = ds[ds.length - 1];
      if (!d) return false;
      d.resolve({ button, values: values ?? Object.fromEntries((d.fields ?? []).map((f) => [f.id, f.value])) });
      return true;
    },
  };
}
