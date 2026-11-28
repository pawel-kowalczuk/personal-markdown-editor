// Cross-pane navigation helpers (outline → editor + preview).
import { EditorSelection } from "@codemirror/state";
import { EditorView } from "@codemirror/view";
import { getView } from "../docs/runtime";
import { getApp } from "../state/store";

let previewScrollToHeading: ((index: number) => void) | null = null;
let suppressSyncUntil = 0;

export function registerPreviewNavigator(fn: ((index: number) => void) | null): void {
  previewScrollToHeading = fn;
}

export function syncSuppressed(): boolean {
  return performance.now() < suppressSyncUntil;
}

export function revealHeading(index: number): void {
  const item = getApp().outline[index];
  if (!item) return;
  suppressSyncUntil = performance.now() + 400;
  const v = getView();
  if (v && getApp().settings.layout.editor) {
    const pos = Math.min(item.offset, v.state.doc.length);
    v.dispatch({ selection: EditorSelection.cursor(v.state.doc.lineAt(pos).to), effects: EditorView.scrollIntoView(pos, { y: "start", yMargin: 8 }) });
    v.focus();
  }
  previewScrollToHeading?.(index);
}
