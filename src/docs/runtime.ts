// Non-reactive per-document runtime data and the single shared EditorView.
import { EditorState, Text, type Extension } from "@codemirror/state";
import { EditorView } from "@codemirror/view";
import { buildExtensions, lineNumbersCompartment, lineNumbersExt, wrapCompartment, wrapExt } from "../editor/setup";
import { getApp } from "../state/store";

export interface DocRuntime {
  state: EditorState;
  /** Content of the version last loaded from / written to disk. */
  savedDoc: Text;
  /** Content signature of the last known disk version (null = never saved). */
  diskHash: string | null;
  /** Content of the document can't be found on disk (deleted / never saved after recovery). */
  forceDirty: boolean;
  revision: number;
  savedRevision: number;
  recoveryRevision: number;
  scrollTop: number;
  previewScrollTop: number;
  /** Disk version the user chose to ignore (keep local changes). */
  snoozedHash: string | null;
  saving: boolean;
  recheckAfterSave: boolean;
  untitledNo: number;
}

export const runtime = new Map<string, DocRuntime>();

type Listener = (id: string) => void;
const changeListeners = new Set<Listener>();
const selectionListeners = new Set<Listener>();
const activateListeners = new Set<Listener>();

export function onDocChange(l: Listener): () => void {
  changeListeners.add(l);
  return () => changeListeners.delete(l);
}
export function onSelectionChange(l: Listener): () => void {
  selectionListeners.add(l);
  return () => selectionListeners.delete(l);
}
export function onActivate(l: Listener): () => void {
  activateListeners.add(l);
  return () => activateListeners.delete(l);
}
export function emitChange(id: string): void {
  for (const l of changeListeners) l(id);
}
export function emitActivate(id: string): void {
  for (const l of activateListeners) l(id);
}

let view: EditorView | null = null;
let shownId: string | null = null;
let extensions: Extension | null = null;
let changeHandler: (id: string, state: EditorState) => void = () => {};
let hooks = { onLink: () => {}, onCodeBlock: () => {} };

export function setChangeHandler(h: (id: string, state: EditorState) => void): void {
  changeHandler = h;
}
export function setEditorHooks(h: typeof hooks): void {
  hooks = h;
}

function sharedExtensions(): Extension {
  if (!extensions) {
    const s = getApp().settings;
    extensions = buildExtensions({
      wrap: s.editor.wrap,
      lineNumbers: s.editor.lineNumbers,
      hooks: { onLink: () => hooks.onLink(), onCodeBlock: () => hooks.onCodeBlock() },
      onUpdate: EditorView.updateListener.of((u) => {
        if (!shownId) return;
        if (u.docChanged) changeHandler(shownId, u.state);
        else {
          const rt = runtime.get(shownId);
          if (rt) rt.state = u.state;
        }
        if (u.selectionSet || u.docChanged) for (const l of selectionListeners) l(shownId);
      }),
    });
  }
  return extensions;
}

export function createState(text: string): EditorState {
  return EditorState.create({ doc: text, extensions: sharedExtensions() });
}

export function getView(): EditorView | null {
  return view;
}
export function shownDocId(): string | null {
  return shownId;
}

export function attachView(parent: HTMLElement): EditorView {
  view = new EditorView({ parent, state: createState("") });
  return view;
}

export function detachView(): void {
  view?.destroy();
  view = null;
  shownId = null;
}

/** Current editor state of a document (live view state for the shown one). */
export function docState(id: string): EditorState | null {
  if (id === shownId && view) return view.state;
  return runtime.get(id)?.state ?? null;
}

/** Shows a document in the editor view, keeping the previous one's state and scroll. */
export function showInView(id: string | null): void {
  if (!view) return;
  if (shownId && shownId !== id) {
    const prev = runtime.get(shownId);
    if (prev) {
      prev.state = view.state;
      prev.scrollTop = view.scrollDOM.scrollTop;
    }
  }
  shownId = id;
  const rt = id ? runtime.get(id) : null;
  if (!rt) {
    view.setState(createState(""));
    return;
  }
  view.setState(rt.state);
  const s = getApp().settings;
  view.dispatch({
    effects: [wrapCompartment.reconfigure(wrapExt(s.editor.wrap)), lineNumbersCompartment.reconfigure(lineNumbersExt(s.editor.lineNumbers))],
  });
  rt.state = view.state;
  const top = rt.scrollTop;
  view.requestMeasure({ read: () => null, write: () => (view!.scrollDOM.scrollTop = top) });
  view.scrollDOM.scrollTop = top;
}

export function reconfigureView(): void {
  if (!view) return;
  const s = getApp().settings;
  view.dispatch({
    effects: [wrapCompartment.reconfigure(wrapExt(s.editor.wrap)), lineNumbersCompartment.reconfigure(lineNumbersExt(s.editor.lineNumbers))],
  });
}
