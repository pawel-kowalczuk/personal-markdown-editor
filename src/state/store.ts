// Reactive UI state (zustand). Heavy per-document data (EditorState, text) lives in the
// non-reactive runtime map in docs/runtime.ts so typing never re-renders React.
import { create } from "zustand";
import type { Encoding, LineEnding } from "../lib/api";
import type { OutlineItem } from "../markdown/parse";
import { DEFAULT_SETTINGS, type Settings } from "../settings/settings";
import type { RecoveryChoice } from "../app/startup";
import type { ThemeDraft } from "../settings/themeEditor";

export type Conflict =
  | { kind: "modified"; diskHash: string }
  | { kind: "deleted" }
  | { kind: "recovered"; diskChanged: boolean; missing: boolean };

export interface DocMeta {
  id: string;
  path: string | null;
  name: string;
  dirty: boolean;
  saving: boolean;
  encoding: Encoding;
  lineEnding: LineEnding;
  mixedLineEndings: boolean;
  readOnlyFile: boolean;
  conflict: Conflict | null;
  notice: string | null;
}

export interface DialogButton {
  id: string;
  label: string;
  primary?: boolean;
  danger?: boolean;
}

export interface DialogField {
  id: string;
  label: string;
  value: string;
  placeholder?: string;
  autoFocus?: boolean;
  list?: string[];
}

export interface DialogSpec {
  title: string;
  message?: string;
  details?: string[];
  fields?: DialogField[];
  buttons: DialogButton[];
  cancelId: string;
  /** Validates field values; return an error message to block confirmation. */
  validate?: (values: Record<string, string>) => string | null;
}

export interface ActiveDialog extends DialogSpec {
  resolve: (r: { button: string; values: Record<string, string> }) => void;
}

export interface Toast {
  id: number;
  text: string;
  kind: "info" | "error" | "success";
}

export interface EditorStats {
  line: number;
  col: number;
  words: number;
  chars: number;
  selChars: number;
  selWords: number;
}

interface AppState {
  ready: boolean;
  docs: DocMeta[];
  activeId: string | null;
  workspace: string | null;
  settings: Settings;
  dialogs: ActiveDialog[];
  toasts: Toast[];
  stats: EditorStats;
  outline: OutlineItem[];
  activeHeading: number;
  renderError: string | null;
  settingsOpen: boolean;
  shortcutsOpen: boolean;
  aboutOpen: boolean;
  recoveryOpen: boolean;
  recoveryEntries: RecoveryChoice[];
  /** Unsaved colour edits of one theme (see settings/themeEditor.ts). */
  themeDraft: ThemeDraft | null;
  dropActive: boolean;
  linkDialog: { text: string; url: string } | null;
  codeDialog: boolean;
  /** Bumped when the tree must reload (external changes). */
  treeTick: number;
}

export const useApp = create<AppState>(() => ({
  ready: false,
  docs: [],
  activeId: null,
  workspace: null,
  settings: DEFAULT_SETTINGS,
  dialogs: [],
  toasts: [],
  stats: { line: 1, col: 1, words: 0, chars: 0, selChars: 0, selWords: 0 },
  outline: [],
  activeHeading: -1,
  renderError: null,
  settingsOpen: false,
  shortcutsOpen: false,
  aboutOpen: false,
  recoveryOpen: false,
  recoveryEntries: [],
  themeDraft: null,
  dropActive: false,
  linkDialog: null,
  codeDialog: false,
  treeTick: 0,
}));

export const getApp = useApp.getState;
export const setApp = useApp.setState;

export function patchDoc(id: string, patch: Partial<DocMeta>): void {
  setApp((s) => ({ docs: s.docs.map((d) => (d.id === id ? { ...d, ...patch } : d)) }));
}

export function docMeta(id: string | null): DocMeta | undefined {
  return id ? getApp().docs.find((d) => d.id === id) : undefined;
}

let toastId = 0;
export function toast(text: string, kind: Toast["kind"] = "info", ms = 3500): void {
  const id = ++toastId;
  setApp((s) => ({ toasts: [...s.toasts.slice(-3), { id, text, kind }] }));
  setTimeout(() => setApp((s) => ({ toasts: s.toasts.filter((t) => t.id !== id) })), ms);
}

/** Shows a modal dialog and resolves with the chosen button and field values. */
export function showDialog(spec: DialogSpec): Promise<{ button: string; values: Record<string, string> }> {
  return new Promise((resolve) => {
    const d: ActiveDialog = {
      ...spec,
      resolve: (r) => {
        setApp((s) => ({ dialogs: s.dialogs.filter((x) => x !== d) }));
        resolve(r);
      },
    };
    setApp((s) => ({ dialogs: [...s.dialogs, d] }));
  });
}

export async function confirmDialog(title: string, message: string, okLabel: string, danger = false): Promise<boolean> {
  const r = await showDialog({
    title,
    message,
    buttons: [
      { id: "ok", label: okLabel, primary: !danger, danger },
      { id: "cancel", label: "Anuluj" },
    ],
    cancelId: "cancel",
  });
  return r.button === "ok";
}

export async function messageDialog(title: string, message: string, details?: string[]): Promise<void> {
  await showDialog({ title, message, details, buttons: [{ id: "ok", label: "OK", primary: true }], cancelId: "ok" });
}

export async function promptDialog(title: string, label: string, value: string, validate?: (v: string) => string | null, okLabel = "OK"): Promise<string | null> {
  const r = await showDialog({
    title,
    fields: [{ id: "v", label, value, autoFocus: true }],
    buttons: [
      { id: "ok", label: okLabel, primary: true },
      { id: "cancel", label: "Anuluj" },
    ],
    cancelId: "cancel",
    validate: validate ? (vals) => validate(vals.v) : undefined,
  });
  return r.button === "ok" ? r.values.v : null;
}
