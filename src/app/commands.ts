// Central command registry used by the menu bar, toolbar, context menus and shortcuts.
import { undo, redo, selectAll } from "@codemirror/commands";
import { openSearchPanel } from "@codemirror/search";
import { EditorSelection, type StateCommand, type Transaction } from "@codemirror/state";
import type { EditorView } from "@codemirror/view";
import { readText, writeText } from "@tauri-apps/plugin-clipboard-manager";
import { getCurrentWindow } from "@tauri-apps/api/window";
import { insertCodeBlock, insertHorizontalRule, linkContext, setHeading, toggleInline, toggleList, toggleQuote } from "../editor/commands";
import { openReplace } from "../editor/setup";
import { getView } from "../docs/runtime";
import {
  closeAll,
  closeDoc,
  closeFolder,
  closeOthers,
  cycleTab,
  newDocument,
  openFileDialog,
  openFolderDialog,
  saveActive,
  saveAll,
} from "../docs/documents";
import { getApp, setApp } from "../state/store";
import { updateSettings } from "./persist";
import { switchTheme } from "../settings/themeEditor";
import { IS_MAC } from "./platform";

export interface Command {
  label: string;
  shortcut?: string;
  run: () => unknown;
  enabled?: () => boolean;
  checked?: () => boolean;
}

const hasDoc = () => getApp().activeId !== null;
const editorVisible = () => getApp().settings.layout.editor;

function withView(fn: (v: EditorView) => unknown, focus = true): () => void {
  return () => {
    const v = getView();
    if (!v || !getApp().activeId) return;
    if (!editorVisible()) updateSettings((s) => ({ layout: { ...s.layout, editor: true } }));
    fn(v);
    if (focus) v.focus();
  };
}

function stateCmd(c: StateCommand) {
  return withView((v) => c({ state: v.state, dispatch: (tr: Transaction) => v.dispatch(tr) }));
}

function selectionText(): string {
  const v = getView();
  const active = document.activeElement;
  if (v && (v.hasFocus || !active || active === document.body)) {
    return v.state.selection.ranges.map((r) => v.state.sliceDoc(r.from, r.to)).join("\n");
  }
  return window.getSelection()?.toString() ?? "";
}

export function openLinkDialog(): void {
  const v = getView();
  if (!v || !hasDoc()) return;
  const info = linkContext(v.state);
  setApp({ linkDialog: { text: info.text, url: info.url } });
}

export function openCodeDialog(): void {
  if (!getView() || !hasDoc()) return;
  setApp({ codeDialog: true });
}

export function applyCodeBlock(lang: string): void {
  withView((v) => insertCodeBlock(lang, v.state, (tr) => v.dispatch(tr)))();
}

function setLayout(patch: Partial<ReturnType<typeof getApp>["settings"]["layout"]>): void {
  updateSettings((s) => ({ layout: { ...s.layout, ...patch } }));
}

export const commands: Record<string, Command> = {
  "file.new": { label: "Nowy dokument", shortcut: "Ctrl+N", run: () => newDocument() },
  "file.open": { label: "Otwórz plik…", shortcut: "Ctrl+O", run: openFileDialog },
  "file.openFolder": { label: "Otwórz folder…", shortcut: "Ctrl+Shift+O", run: openFolderDialog },
  "file.closeFolder": { label: "Zamknij folder", run: closeFolder, enabled: () => getApp().workspace !== null },
  "file.save": { label: "Zapisz", shortcut: "Ctrl+S", run: () => saveActive(false), enabled: hasDoc },
  "file.saveAs": { label: "Zapisz jako…", shortcut: "Ctrl+Shift+S", run: () => saveActive(true), enabled: hasDoc },
  "file.saveAll": { label: "Zapisz wszystko", shortcut: "Ctrl+Alt+S", run: saveAll, enabled: () => getApp().docs.some((d) => d.dirty) },
  "file.close": { label: "Zamknij zakładkę", shortcut: "Ctrl+W", run: () => getApp().activeId && closeDoc(getApp().activeId!), enabled: hasDoc },
  "file.closeOthers": { label: "Zamknij pozostałe zakładki", run: () => getApp().activeId && closeOthers(getApp().activeId!), enabled: () => getApp().docs.length > 1 },
  "file.closeAll": { label: "Zamknij wszystkie zakładki", run: closeAll, enabled: hasDoc },
  "app.settings": { label: "Ustawienia…", shortcut: "Ctrl+,", run: () => setApp({ settingsOpen: true }) },
  "app.quit": { label: "Zakończ", shortcut: "Alt+F4", run: () => getCurrentWindow().close() },
  "tab.next": { label: "Następna zakładka", shortcut: "Ctrl+Tab", run: () => cycleTab(1) },
  "tab.prev": { label: "Poprzednia zakładka", shortcut: "Ctrl+Shift+Tab", run: () => cycleTab(-1) },

  "edit.undo": { label: "Cofnij", shortcut: "Ctrl+Z", run: withView((v) => undo(v)), enabled: hasDoc },
  "edit.redo": { label: "Ponów", shortcut: "Ctrl+Y", run: withView((v) => redo(v)), enabled: hasDoc },
  "edit.cut": {
    label: "Wytnij",
    shortcut: "Ctrl+X",
    enabled: hasDoc,
    run: withView((v) => {
      const text = v.state.selection.ranges.map((r) => v.state.sliceDoc(r.from, r.to)).join("\n");
      if (!text) return;
      void writeText(text);
      v.dispatch(v.state.replaceSelection(""), { userEvent: "delete.cut" });
    }),
  },
  "edit.copy": { label: "Kopiuj", shortcut: "Ctrl+C", run: () => void writeText(selectionText()) },
  "edit.paste": {
    label: "Wklej",
    shortcut: "Ctrl+V",
    enabled: hasDoc,
    run: () =>
      void readText()
        .then((t) => withView((v) => v.dispatch(v.state.replaceSelection(t), { userEvent: "input.paste", scrollIntoView: true }))())
        .catch(() => {}),
  },
  "edit.selectAll": { label: "Zaznacz wszystko", shortcut: "Ctrl+A", run: withView((v) => selectAll(v)), enabled: hasDoc },
  "edit.find": { label: "Znajdź…", shortcut: "Ctrl+F", run: withView((v) => openSearchPanel(v), false), enabled: hasDoc },
  "edit.replace": { label: "Znajdź i zamień…", shortcut: "Ctrl+H", run: withView((v) => openReplace(v), false), enabled: hasDoc },

  "fmt.bold": { label: "Pogrubienie", shortcut: "Ctrl+B", run: stateCmd(toggleInline("**")), enabled: hasDoc },
  "fmt.italic": { label: "Kursywa", shortcut: "Ctrl+I", run: stateCmd(toggleInline("*")), enabled: hasDoc },
  "fmt.strike": { label: "Przekreślenie", shortcut: "Ctrl+Shift+X", run: stateCmd(toggleInline("~~")), enabled: hasDoc },
  "fmt.code": { label: "Kod w tekście", shortcut: "Ctrl+E", run: stateCmd(toggleInline("`")), enabled: hasDoc },
  "fmt.codeblock": { label: "Blok kodu…", shortcut: "Ctrl+Shift+C", run: openCodeDialog, enabled: hasDoc },
  "fmt.link": { label: "Wstaw link…", shortcut: "Ctrl+K", run: openLinkDialog, enabled: hasDoc },
  "fmt.hr": { label: "Linia pozioma", run: stateCmd(insertHorizontalRule), enabled: hasDoc },
  "fmt.ul": { label: "Lista punktowana", shortcut: "Ctrl+Shift+8", run: stateCmd(toggleList("bullet")), enabled: hasDoc },
  "fmt.ol": { label: "Lista numerowana", shortcut: "Ctrl+Shift+7", run: stateCmd(toggleList("ordered")), enabled: hasDoc },
  "fmt.task": { label: "Checklista", shortcut: "Ctrl+Shift+9", run: stateCmd(toggleList("task")), enabled: hasDoc },
  "fmt.quote": { label: "Cytat", shortcut: "Ctrl+Shift+Q", run: stateCmd(toggleQuote), enabled: hasDoc },
  ...Object.fromEntries(
    [1, 2, 3, 4, 5, 6].map((n) => [`fmt.h${n}`, { label: `Nagłówek ${n}`, shortcut: `Ctrl+${n}`, run: stateCmd(setHeading(n)), enabled: hasDoc } as Command]),
  ),

  "view.sidebar": {
    label: "Panel boczny",
    shortcut: "Ctrl+\\",
    run: () => setLayout({ sidebar: !getApp().settings.layout.sidebar }),
    checked: () => getApp().settings.layout.sidebar,
  },
  "view.outline": {
    label: "Struktura dokumentu",
    run: () => setLayout({ outline: !getApp().settings.layout.outline, sidebar: true }),
    checked: () => getApp().settings.layout.outline,
  },
  "view.editor": {
    label: "Edytor",
    run: () => {
      const l = getApp().settings.layout;
      setLayout(l.editor && l.preview ? { editor: false } : { editor: true });
    },
    checked: () => getApp().settings.layout.editor,
  },
  "view.preview": {
    label: "Podgląd",
    run: () => {
      const l = getApp().settings.layout;
      setLayout(l.preview && l.editor ? { preview: false } : { preview: true });
    },
    checked: () => getApp().settings.layout.preview,
  },
  "view.editorOnly": { label: "Tylko edytor", shortcut: "Ctrl+Alt+1", run: () => setLayout({ editor: true, preview: false }) },
  "view.both": { label: "Edytor i podgląd", shortcut: "Ctrl+Alt+2", run: () => setLayout({ editor: true, preview: true }) },
  "view.previewOnly": { label: "Tylko podgląd", shortcut: "Ctrl+Alt+3", run: () => setLayout({ editor: false, preview: true }) },
  "view.wrap": {
    label: "Zawijanie wierszy",
    shortcut: "Alt+Z",
    run: () => updateSettings((s) => ({ editor: { ...s.editor, wrap: !s.editor.wrap } })),
    checked: () => getApp().settings.editor.wrap,
  },
  "view.lineNumbers": {
    label: "Numery wierszy",
    run: () => updateSettings((s) => ({ editor: { ...s.editor, lineNumbers: !s.editor.lineNumbers } })),
    checked: () => getApp().settings.editor.lineNumbers,
  },
  "view.syncScroll": {
    label: "Synchronizacja przewijania",
    run: () => updateSettings((s) => ({ sync: { ...s.sync, scroll: !s.sync.scroll } })),
    checked: () => getApp().settings.sync.scroll,
  },
  "view.syncSelection": {
    label: "Synchronizacja zaznaczenia",
    run: () => updateSettings((s) => ({ sync: { ...s.sync, selection: !s.sync.selection } })),
    checked: () => getApp().settings.sync.selection,
  },
  "view.themeDeepDark": { label: "Motyw Deep Dark", run: () => switchTheme("deepDark"), checked: () => getApp().settings.theme === "deepDark" },
  "view.themeDark": { label: "Motyw Dark", run: () => switchTheme("dark"), checked: () => getApp().settings.theme === "dark" },

  "help.shortcuts": { label: "Skróty klawiaturowe", shortcut: "F1", run: () => setApp({ shortcutsOpen: true }) },
  "help.about": { label: "O programie", run: () => setApp({ aboutOpen: true }) },
};

// macOS conventions: ⇧⌘Z redo, ⌥⌘F replace (⌘H hides the app), ⌃Tab cycles tabs (⌘Tab is the app switcher).
if (IS_MAC) {
  commands["edit.redo"].shortcut = "Ctrl+Shift+Z";
  commands["edit.replace"].shortcut = "Ctrl+Alt+F";
  commands["tab.next"].shortcut = "Control+Tab";
  commands["tab.prev"].shortcut = "Control+Shift+Tab";
}

export function runCommand(id: string): void {
  const c = commands[id];
  if (!c || (c.enabled && !c.enabled())) return;
  void Promise.resolve(c.run()).catch((e) => console.error(e));
}

/** Normalizes a KeyboardEvent into the "Ctrl+Shift+X" notation used above. */
export function eventCombo(e: KeyboardEvent, mac = IS_MAC): string {
  const parts: string[] = [];
  if (mac) {
    // ⌘ is the primary modifier; the physical Control key stays distinct (⌃A, ⌃E… are text navigation).
    if (e.ctrlKey) parts.push("Control");
    if (e.metaKey) parts.push("Ctrl");
  } else if (e.ctrlKey || e.metaKey) parts.push("Ctrl");
  if (e.altKey) parts.push("Alt");
  if (e.shiftKey) parts.push("Shift");
  let k = e.key;
  if (e.code.startsWith("Digit")) k = e.code.slice(5);
  // ⌥ changes e.key on macOS (⌥F gives "ƒ"): use the physical key.
  else if (mac && e.code.startsWith("Key")) k = e.code.slice(3);
  else if (e.code === "Backslash") k = "\\";
  else if (e.code === "Comma") k = ",";
  else if (k.length === 1) k = k.toUpperCase();
  parts.push(k);
  return parts.join("+");
}

/** Shortcuts handled by the application regardless of focus (except in dialogs). */
export const GLOBAL_KEYS: Record<string, string> = {};
/** Shortcuts that belong to the editor; routed to it when focus is elsewhere (not in inputs). */
export const EDITOR_KEYS = new Set([...(IS_MAC ? ["Ctrl+Alt+F"] : []), "Ctrl+Z", "Ctrl+Y", "Ctrl+Shift+Z", "Ctrl+F", "Ctrl+H", "Ctrl+B", "Ctrl+I", "Ctrl+K", "Ctrl+E", "Ctrl+Shift+X", "Ctrl+Shift+C", "Ctrl+Shift+Q", "Ctrl+Shift+7", "Ctrl+Shift+8", "Ctrl+Shift+9", "Ctrl+1", "Ctrl+2", "Ctrl+3", "Ctrl+4", "Ctrl+5", "Ctrl+6"]);
for (const [id, c] of Object.entries(commands)) {
  if (!c.shortcut || c.shortcut === "Alt+F4") continue;
  if (EDITOR_KEYS.has(c.shortcut) || ["Ctrl+A", "Ctrl+C", "Ctrl+X", "Ctrl+V"].includes(c.shortcut)) continue;
  GLOBAL_KEYS[c.shortcut] = id;
}
GLOBAL_KEYS["Ctrl+F4"] = "file.close";
GLOBAL_KEYS["Ctrl+PageDown"] = "tab.next";
GLOBAL_KEYS["Ctrl+PageUp"] = "tab.prev";
GLOBAL_KEYS["Ctrl+Shift+Z"] = "edit.redo";

export const EDITOR_KEY_COMMANDS: Record<string, string> = {};
for (const [id, c] of Object.entries(commands)) if (c.shortcut && EDITOR_KEYS.has(c.shortcut)) EDITOR_KEY_COMMANDS[c.shortcut] = id;
EDITOR_KEY_COMMANDS["Ctrl+Shift+Z"] = "edit.redo";
delete GLOBAL_KEYS["Ctrl+Shift+Z"];

/** Browser/WebView accelerators that must never act inside the app. */
export const BLOCKED_KEYS = new Set(["F5", "Ctrl+R", "Ctrl+Shift+R", "Ctrl+P", "Ctrl+Shift+P", "Ctrl+U", "Ctrl+J", "F7", "Ctrl+Shift+I", "Ctrl+Shift+J", "Ctrl+Shift+Delete", "Ctrl+=", "Ctrl+-", "Ctrl+0", "Ctrl++", "F12", "Ctrl+T", "Ctrl+Shift+T", "Ctrl+Shift+N"]);

export { EditorSelection };
