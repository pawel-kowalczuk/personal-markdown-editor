// Document lifecycle: new / open / save / close, external change handling and conflicts.
import { EditorState, Text, type TransactionSpec } from "@codemirror/state";
import { open as openDialog, save as saveDialog } from "@tauri-apps/plugin-dialog";
import { api, errorMessage, isFsError, type Expect, type ReadResult } from "../lib/api";
import { basename, dirname, pathKey as pathKeyOf, pathSep } from "../markdown/urls";
import { DEFAULT_LINE_ENDING, displayKeysInText } from "../app/platform";
import { pushRecent } from "../settings/settings";
import { confirmDialog, docMeta, getApp, messageDialog, patchDoc, setApp, showDialog, toast, type DocMeta } from "../state/store";
import { createState, docState, emitActivate, emitChange, getView, runtime, setChangeHandler, showInView, shownDocId, type DocRuntime } from "./runtime";
import { deleteRecovery } from "./recovery";
import { scheduleSessionSave, updateSettings } from "../app/persist";

const MD_FILTERS = [
  { name: "Markdown", extensions: ["md", "markdown", "mdown", "mkd", "mdx"] },
  { name: "Pliki tekstowe", extensions: ["txt"] },
  { name: "Wszystkie pliki", extensions: ["*"] },
];

let idCounter = 0;
export function newId(): string {
  idCounter++;
  return `d${Date.now().toString(36)}${idCounter.toString(36)}${Math.random().toString(36).slice(2, 6)}`;
}

export const pathKey = pathKeyOf;

export function findByPath(path: string): DocMeta | undefined {
  const k = pathKey(path);
  return getApp().docs.find((d) => pathKey(d.path) === k);
}

function computeDirty(rt: DocRuntime, doc: Text): boolean {
  if (rt.forceDirty) return true;
  if (doc.length !== rt.savedDoc.length) return true;
  return !doc.eq(rt.savedDoc);
}

// Called for every editor transaction that changes the document.
setChangeHandler((id, state) => {
  const rt = runtime.get(id);
  if (!rt) return;
  rt.state = state;
  rt.revision++;
  const dirty = computeDirty(rt, state.doc);
  const meta = docMeta(id);
  if (meta && meta.dirty !== dirty) patchDoc(id, { dirty });
  emitChange(id);
});

/** Applies a change to any document (shown or not); returns false if unknown. */
export function applyToDoc(id: string, spec: TransactionSpec): boolean {
  const view = getView();
  if (id === shownDocId() && view) {
    view.dispatch(spec);
    return true;
  }
  const rt = runtime.get(id);
  if (!rt) return false;
  const tr = rt.state.update(spec);
  rt.state = tr.state;
  if (tr.docChanged) {
    rt.revision++;
    const dirty = computeDirty(rt, rt.state.doc);
    patchDoc(id, { dirty });
    emitChange(id);
  }
  return true;
}

function refreshDirty(id: string): void {
  const rt = runtime.get(id);
  const st = docState(id);
  if (!rt || !st) return;
  patchDoc(id, { dirty: computeDirty(rt, st.doc) });
}

function nextUntitled(): number {
  const used = new Set([...runtime.values()].map((r) => r.untitledNo));
  let n = 1;
  while (used.has(n)) n++;
  return n;
}

function addDoc(meta: DocMeta, rt: DocRuntime, activate = true, atEnd = false): void {
  runtime.set(meta.id, rt);
  setApp((s) => {
    const idx = s.docs.findIndex((d) => d.id === s.activeId);
    const docs = [...s.docs];
    docs.splice(idx >= 0 && !atEnd ? idx + 1 : docs.length, 0, meta);
    return { docs };
  });
  if (activate) activateDoc(meta.id);
  scheduleSessionSave();
  syncWatches();
}

function makeRuntime(text: string, diskHash: string | null, untitledNo = 0): DocRuntime {
  const state = createState(text);
  return {
    state,
    savedDoc: state.doc,
    diskHash,
    forceDirty: false,
    revision: 0,
    savedRevision: 0,
    recoveryRevision: 0,
    scrollTop: 0,
    previewScrollTop: 0,
    snoozedHash: null,
    saving: false,
    recheckAfterSave: false,
    untitledNo,
  };
}

/** Creates an untitled document; by default next to the active tab, `atEnd` puts it after the last tab. */
export function newDocument(content = "", opts?: { id?: string; name?: string; activate?: boolean; atEnd?: boolean }): string {
  const n = nextUntitled();
  const id = opts?.id ?? newId();
  const rt = makeRuntime("", null, n);
  if (content) rt.state = rt.state.update({ changes: { from: 0, insert: content } }).state;
  const meta: DocMeta = {
    id,
    path: null,
    name: opts?.name ?? `Bez tytułu ${n}`,
    dirty: content.length > 0,
    saving: false,
    encoding: "utf8",
    lineEnding: DEFAULT_LINE_ENDING,
    mixedLineEndings: false,
    readOnlyFile: false,
    conflict: null,
    notice: null,
  };
  addDoc(meta, rt, opts?.activate ?? true, opts?.atEnd ?? false);
  return id;
}

function encodingNotice(r: ReadResult): string | null {
  if (r.encoding === "windows1250")
    return "Plik nie jest zapisany w UTF-8. Otwarto go jako Windows-1250 (bez utraty znaków). Zapis wymaga konwersji do UTF-8.";
  if (r.encoding === "utf16le" || r.encoding === "utf16be") return "Plik jest zapisany w UTF-16. Zapis wymaga konwersji do UTF-8.";
  if (r.mixedLineEndings) return "Plik zawiera mieszane zakończenia wierszy. Przy zapisie zostaną ujednolicone.";
  return null;
}

function canonicalText(content: string): string {
  return content.indexOf("\r") >= 0 ? content.replace(/\r\n?/g, "\n") : content;
}

/** Opens a file (or activates its tab). Returns the doc id or null. */
export async function openFile(path: string, opts?: { activate?: boolean; quiet?: boolean }): Promise<string | null> {
  const existing = findByPath(path);
  if (existing) {
    if (opts?.activate !== false) activateDoc(existing.id);
    return existing.id;
  }
  let r: ReadResult;
  try {
    r = await api.readFile(path);
  } catch (e) {
    if (!opts?.quiet) await messageDialog("Nie można otworzyć pliku", `${basename(path)}\n\n${errorMessage(e)}`);
    return null;
  }
  // The canonical path may differ in case / form from the requested one.
  const again = findByPath(r.path);
  if (again) {
    if (opts?.activate !== false) activateDoc(again.id);
    return again.id;
  }
  const id = newId();
  const meta: DocMeta = {
    id,
    path: r.path,
    name: basename(r.path),
    dirty: false,
    saving: false,
    encoding: r.encoding,
    lineEnding: r.lineEnding,
    mixedLineEndings: r.mixedLineEndings,
    readOnlyFile: r.readonly,
    conflict: null,
    notice: encodingNotice(r),
  };
  const roots = [...getApp().docs.filter((d) => d.path).map((d) => dirname(d.path!)), dirname(r.path)];
  const ws = getApp().workspace;
  await api.setAssetRoots(ws ? [ws, ...roots] : roots).catch(() => {});
  addDoc(meta, makeRuntime(canonicalText(r.content), r.hash), opts?.activate !== false);
  updateSettings((s) => ({ recentFiles: pushRecent(s.recentFiles, r.path) }));
  return id;
}

export async function openFileDialog(): Promise<void> {
  const ws = getApp().workspace;
  const res = await openDialog({ multiple: true, directory: false, filters: MD_FILTERS, defaultPath: ws ?? undefined, title: "Otwórz plik" });
  if (!res) return;
  for (const p of Array.isArray(res) ? res : [res]) await openFile(p);
}

export async function openFolderDialog(): Promise<void> {
  const res = await openDialog({ directory: true, multiple: false, title: "Otwórz folder", defaultPath: getApp().workspace ?? undefined });
  if (typeof res === "string") await openFolder(res);
}

export async function openFolder(path: string): Promise<void> {
  const canon = await api.canonicalPath(path);
  if ((await api.pathKind(canon)) !== "dir") {
    await messageDialog("Nie można otworzyć folderu", `Folder nie istnieje lub jest niedostępny:\n${path}`);
    return;
  }
  setApp({ workspace: canon });
  updateSettings((s) => ({ recentFolders: pushRecent(s.recentFolders, canon), layout: { ...s.layout, sidebar: true } }));
  scheduleSessionSave();
  syncWatches();
}

export function closeFolder(): void {
  setApp({ workspace: null });
  scheduleSessionSave();
  syncWatches();
}

/** Opens paths coming from the command line, Explorer or drag & drop. */
export async function openPaths(paths: string[]): Promise<void> {
  for (const p of paths) {
    const kind = await api.pathKind(p);
    if (kind === "dir") await openFolder(p);
    else if (kind === "file") await openFile(p);
    else toast(`Nie znaleziono: ${p}`, "error");
  }
}

export function activateDoc(id: string | null): void {
  if (id && !runtime.has(id)) return;
  showInView(id);
  setApp({ activeId: id });
  if (id) emitActivate(id);
  scheduleSessionSave();
}

export function cycleTab(dir: 1 | -1): void {
  const { docs, activeId } = getApp();
  if (docs.length < 2) return;
  const i = docs.findIndex((d) => d.id === activeId);
  activateDoc(docs[(i + dir + docs.length) % docs.length].id);
}

export function moveTab(id: string, toIndex: number): void {
  setApp((s) => {
    const docs = [...s.docs];
    const from = docs.findIndex((d) => d.id === id);
    if (from < 0) return {};
    const [d] = docs.splice(from, 1);
    docs.splice(Math.max(0, Math.min(toIndex, docs.length)), 0, d);
    return { docs };
  });
  scheduleSessionSave();
}

// ---------------------------------------------------------------------------------------
// Saving

/**
 * Answers for the Save As dialog queued by automated tests (installed only in test mode,
 * see app/testHooks.ts). Native dialogs cannot be driven by WebDriver; `null` = cancel.
 */
export const testSaveDialogAnswers: (string | null)[] = [];
let testMode = false;
export function enableTestSaveDialog(): void {
  testMode = true;
}

async function chooseSavePath(meta: DocMeta): Promise<string | null> {
  if (testMode && testSaveDialogAnswers.length) return testSaveDialogAnswers.shift() ?? null;
  const ws = getApp().workspace;
  const base = meta.path ? dirname(meta.path) : ws;
  const name = meta.path ? meta.name : `${meta.name.replace(/[\\/:*?"<>|]/g, "")}.md`;
  const p = await saveDialog({ title: "Zapisz jako", defaultPath: base ? `${base}${pathSep(base)}${name}` : name, filters: MD_FILTERS });
  return p ?? null;
}

/**
 * Saves a document. Returns true only when the content is safely on disk.
 * `as` forces the Save As dialog; `overwriteHash` is the disk signature the user agreed to overwrite.
 */
export async function saveDoc(id: string, opts: { as?: boolean; overwriteHash?: string } = {}): Promise<boolean> {
  const meta = docMeta(id);
  const rt = runtime.get(id);
  if (!meta || !rt) return false;
  if (rt.saving) {
    toast("Zapis tego dokumentu już trwa.");
    return false;
  }
  let path = meta.path;
  let expect: Expect;
  let isNewTarget = false;
  if (!path || opts.as) {
    path = await chooseSavePath(meta);
    if (!path) return false; // cancelled: document stays open and unchanged
    const other = findByPath(path);
    if (other && other.id !== id) {
      await messageDialog("Nie można zapisać", `Plik „${basename(path)}” jest otwarty w innej zakładce. Zamknij tę zakładkę i spróbuj ponownie.`);
      return false;
    }
    // The system dialog already asked about overwriting an existing file.
    expect = { type: "any" };
    isNewTarget = pathKey(path) !== pathKey(meta.path);
  } else if (opts.overwriteHash) {
    expect = { type: "hash", hash: opts.overwriteHash };
  } else if (meta.conflict?.kind === "deleted" || rt.diskHash === null) {
    expect = { type: "missing" };
  } else {
    expect = { type: "hash", hash: rt.diskHash };
  }

  let encoding = meta.encoding;
  if (encoding !== "utf8" && encoding !== "utf8-bom") {
    const ok = await confirmDialog(
      "Konwersja kodowania",
      `Dokument „${meta.name}” został otwarty jako ${encoding === "windows1250" ? "Windows-1250" : "UTF-16"}. Zapis nastąpi w kodowaniu UTF-8. Kontynuować?`,
      "Zapisz jako UTF-8",
    );
    if (!ok) return false;
    encoding = "utf8";
  }

  const state = docState(id)!;
  const snapshot = state.doc;
  const revAtStart = rt.revision;
  // Unmodified document already on disk: nothing to write.
  if (!isNewTarget && !opts.as && !opts.overwriteHash && meta.path && !computeDirty(rt, snapshot) && expect.type === "hash") {
    const st = await api.fileStatus(meta.path, true);
    if (st.exists && st.hash === rt.diskHash) return true;
  }
  rt.saving = true;
  patchDoc(id, { saving: true });
  try {
    const res = await api.saveFile(path, snapshot.toString(), encoding, meta.lineEnding, expect);
    rt.diskHash = res.hash;
    rt.savedDoc = snapshot;
    rt.forceDirty = false;
    rt.savedRevision = revAtStart;
    rt.snoozedHash = null;
    const newPath = res.path;
    const dirtyNow = computeDirty(rt, docState(id)!.doc);
    patchDoc(id, {
      path: newPath,
      name: basename(newPath),
      encoding,
      dirty: dirtyNow,
      saving: false,
      conflict: null,
      readOnlyFile: false,
      mixedLineEndings: false,
      notice: null,
    });
    if (rt.revision === revAtStart) {
      await deleteRecovery(id);
      rt.recoveryRevision = rt.revision;
    }
    if (pathKey(newPath) !== pathKey(meta.path)) {
      updateSettings((s) => ({ recentFiles: pushRecent(s.recentFiles, newPath) }));
      syncWatches();
      scheduleSessionSave();
      emitChange(id); // image base directory may have changed
    }
    return true;
  } catch (e) {
    patchDoc(id, { saving: false });
    if (isFsError(e) && e.kind === "conflict" && e.diskHash) {
      patchDoc(id, { conflict: { kind: "modified", diskHash: e.diskHash } });
      toast("Zapis wstrzymany: plik został zmieniony na dysku przez inny program.", "error", 6000);
      return false;
    }
    if (isFsError(e) && e.kind === "missing") {
      rt.forceDirty = true;
      patchDoc(id, { conflict: { kind: "deleted" }, dirty: true });
      toast("Plik nie istnieje już na dysku. Wybierz, co zrobić z dokumentem.", "error", 6000);
      return false;
    }
    if (isFsError(e) && e.kind === "readonly") {
      const r = await showDialog({
        title: "Plik tylko do odczytu",
        message: `Nie można zapisać „${meta.name}”, ponieważ plik jest oznaczony jako tylko do odczytu.`,
        buttons: [
          { id: "as", label: "Zapisz jako…", primary: true },
          { id: "cancel", label: "Anuluj" },
        ],
        cancelId: "cancel",
      });
      return r.button === "as" ? saveDoc(id, { as: true }) : false;
    }
    const r = await showDialog({
      title: "Błąd zapisu",
      message: `Nie udało się zapisać dokumentu „${meta.name}”. Dokument pozostaje otwarty, a zmiany nie zostały utracone.`,
      details: [errorMessage(e)],
      buttons: [
        { id: "retry", label: "Ponów" },
        { id: "as", label: "Zapisz jako…", primary: true },
        { id: "cancel", label: "Anuluj" },
      ],
      cancelId: "cancel",
    });
    if (r.button === "retry") return saveDoc(id, opts);
    if (r.button === "as") return saveDoc(id, { as: true });
    return false;
  } finally {
    rt.saving = false;
    if (rt.recheckAfterSave) {
      rt.recheckAfterSave = false;
      void checkDoc(id);
    }
  }
}

export async function saveActive(as = false): Promise<boolean> {
  const id = getApp().activeId;
  return id ? saveDoc(id, { as }) : false;
}

export async function saveAll(): Promise<boolean> {
  let ok = true;
  for (const d of getApp().docs) {
    if (d.dirty) ok = (await saveDoc(d.id)) && ok;
  }
  return ok;
}

// ---------------------------------------------------------------------------------------
// Closing

/** Asks about unsaved changes. Returns the ids that may be closed (saved or discarded). */
async function resolveUnsaved(ids: string[], context: "close" | "quit"): Promise<{ proceed: string[]; discarded: string[] } | null> {
  const dirty = ids.map((id) => docMeta(id)).filter((d): d is DocMeta => !!d && d.dirty);
  if (dirty.length === 0) return { proceed: ids, discarded: [] };
  const single = dirty.length === 1;
  const r = await showDialog({
    title: context === "quit" ? "Zamykanie aplikacji" : "Niezapisane zmiany",
    message: single ? `Zapisać zmiany w dokumencie „${dirty[0].name}”?` : "Następujące dokumenty zawierają niezapisane zmiany:",
    details: single ? undefined : dirty.map((d) => d.path ?? d.name),
    buttons: [
      { id: "save", label: single ? "Zapisz" : "Zapisz wszystkie", primary: true },
      { id: "discard", label: "Nie zapisuj", danger: true },
      { id: "cancel", label: "Anuluj" },
    ],
    cancelId: "cancel",
  });
  if (r.button === "cancel") return null;
  if (r.button === "discard") return { proceed: ids, discarded: dirty.map((d) => d.id) };
  const failed = new Set<string>();
  for (const d of dirty) {
    activateDoc(d.id);
    if (!(await saveDoc(d.id))) {
      failed.add(d.id);
      break; // stop at the first failure or cancellation; the rest stays open
    }
  }
  if (failed.size) {
    const stop = new Set(dirty.filter((d) => docMeta(d.id)?.dirty).map((d) => d.id));
    return { proceed: ids.filter((i) => !stop.has(i)), discarded: [] };
  }
  return { proceed: ids, discarded: [] };
}

function removeDocs(ids: string[]): void {
  if (!ids.length) return;
  const set = new Set(ids);
  const { docs, activeId } = getApp();
  let nextActive = activeId;
  if (activeId && set.has(activeId)) {
    const idx = docs.findIndex((d) => d.id === activeId);
    const remaining = docs.filter((d) => !set.has(d.id));
    nextActive = remaining.length ? remaining[Math.min(idx, remaining.length - 1)]?.id ?? remaining[remaining.length - 1].id : null;
  }
  if (nextActive !== activeId) activateDoc(nextActive);
  for (const id of ids) runtime.delete(id);
  setApp((s) => ({ docs: s.docs.filter((d) => !set.has(d.id)) }));
  scheduleSessionSave();
  syncWatches();
}

export async function closeDocs(ids: string[]): Promise<boolean> {
  const res = await resolveUnsaved(ids, "close");
  if (!res) return false;
  for (const id of res.discarded) await deleteRecovery(id);
  for (const id of res.proceed) if (!docMeta(id)?.dirty) await deleteRecovery(id);
  removeDocs(res.proceed);
  return res.proceed.length === ids.length;
}

export const closeDoc = (id: string) => closeDocs([id]);
export const closeAll = () => closeDocs(getApp().docs.map((d) => d.id));
export const closeOthers = (keep: string) => closeDocs(getApp().docs.filter((d) => d.id !== keep).map((d) => d.id));

/** Confirms unsaved changes before quitting. Returns true if the app may exit. */
export async function confirmQuit(): Promise<boolean> {
  const ids = getApp().docs.map((d) => d.id);
  const res = await resolveUnsaved(ids, "quit");
  if (!res || res.proceed.length !== ids.length) return false;
  for (const id of res.discarded) await deleteRecovery(id);
  return true;
}

// ---------------------------------------------------------------------------------------
// External changes

/** Minimal change set turning `a` into `b` (keeps cursor/scroll stable on reload). */
export function diffChange(a: string, b: string): { from: number; to: number; insert: string } | null {
  if (a === b) return null;
  let s = 0;
  const max = Math.min(a.length, b.length);
  while (s < max && a.charCodeAt(s) === b.charCodeAt(s)) s++;
  let ea = a.length;
  let eb = b.length;
  while (ea > s && eb > s && a.charCodeAt(ea - 1) === b.charCodeAt(eb - 1)) {
    ea--;
    eb--;
  }
  return { from: s, to: ea, insert: b.slice(s, eb) };
}

/** Replaces the editor content with the disk version as one undoable step. */
async function loadFromDisk(id: string, notify: boolean): Promise<boolean> {
  const meta = docMeta(id);
  const rt = runtime.get(id);
  if (!meta?.path || !rt) return false;
  let r: ReadResult;
  try {
    r = await api.readFile(meta.path);
  } catch (e) {
    toast(`Nie można odczytać „${meta.name}”: ${errorMessage(e)}`, "error");
    return false;
  }
  const text = canonicalText(r.content);
  const cur = docState(id)!.doc.toString();
  const ch = diffChange(cur, text);
  rt.diskHash = r.hash;
  rt.forceDirty = false;
  rt.snoozedHash = null;
  if (ch) applyToDoc(id, { changes: ch, userEvent: "external.reload" });
  rt.savedDoc = docState(id)!.doc;
  rt.savedRevision = rt.revision;
  patchDoc(id, {
    dirty: false,
    conflict: null,
    encoding: r.encoding,
    lineEnding: r.lineEnding,
    mixedLineEndings: r.mixedLineEndings,
    readOnlyFile: r.readonly,
    notice: encodingNotice(r),
  });
  await deleteRecovery(id);
  rt.recoveryRevision = rt.revision;
  if (notify) toast(`Odświeżono „${meta.name}” – plik został zmieniony na dysku.`);
  return true;
}

const checking = new Map<string, Promise<void>>();
const renameHints = new Map<string, string>();

/** Compares a document with the disk version and reacts (reload / conflict / deleted). */
export function checkDoc(id: string): Promise<void> {
  const running = checking.get(id);
  if (running) return running;
  const p = doCheck(id).finally(() => checking.delete(id));
  checking.set(id, p);
  return p;
}

async function doCheck(id: string): Promise<void> {
  const meta = docMeta(id);
  const rt = runtime.get(id);
  if (!meta?.path || !rt) return;
  if (rt.saving) {
    rt.recheckAfterSave = true;
    return;
  }
  let st = await api.fileStatus(meta.path, true);
  if (!st.exists) {
    // Editors often replace files via delete + rename; give the sequence time to finish.
    await new Promise((r) => setTimeout(r, 350));
    st = await api.fileStatus(meta.path, true);
  }
  const cur = docMeta(id);
  if (!cur || cur.path !== meta.path || rt.saving) return;
  if (!st.exists) {
    const movedTo = renameHints.get(pathKey(meta.path)!);
    if (movedTo && (await api.pathKind(movedTo)) === "file" && !findByPath(movedTo)) {
      const stTo = await api.fileStatus(movedTo, true);
      if (stTo.hash === rt.diskHash) {
        patchDoc(id, { path: movedTo, name: basename(movedTo) });
        toast(`Plik przeniesiono lub zmieniono jego nazwę: ${basename(movedTo)}`);
        syncWatches();
        scheduleSessionSave();
        return;
      }
    }
    if (cur.conflict?.kind !== "deleted") {
      rt.forceDirty = true;
      patchDoc(id, { conflict: { kind: "deleted" }, dirty: true });
    }
    return;
  }
  if (cur.readOnlyFile !== st.readonly) patchDoc(id, { readOnlyFile: st.readonly });
  if (st.hash === rt.diskHash) {
    if (cur.conflict?.kind === "deleted") {
      rt.forceDirty = false;
      patchDoc(id, { conflict: null });
      refreshDirty(id);
    }
    return;
  }
  if (!st.hash) return;
  if (!cur.dirty && cur.conflict?.kind !== "deleted") {
    await loadFromDisk(id, true);
    return;
  }
  if (rt.snoozedHash === st.hash) return;
  if (cur.conflict?.kind === "modified" && cur.conflict.diskHash === st.hash) return;
  patchDoc(id, { conflict: { kind: "modified", diskHash: st.hash } });
}

export function noteRename(from: string, to: string): void {
  renameHints.set(pathKey(from)!, to);
  setTimeout(() => renameHints.delete(pathKey(from)!), 5000);
}

export async function checkAllDocs(): Promise<void> {
  await Promise.all(getApp().docs.filter((d) => d.path).map((d) => checkDoc(d.id)));
}

// Conflict resolution actions --------------------------------------------------------------

export async function conflictReload(id: string): Promise<void> {
  const meta = docMeta(id);
  if (!meta) return;
  const ok = await confirmDialog(
    "Wczytać wersję z dysku?",
    `Lokalne, niezapisane zmiany w „${meta.name}” zostaną zastąpione wersją z dysku. Operację można cofnąć (${displayKeysInText("Ctrl+Z")}).`,
    "Wczytaj z dysku",
    true,
  );
  if (ok) await loadFromDisk(id, false);
}

export function conflictKeepLocal(id: string): void {
  const meta = docMeta(id);
  const rt = runtime.get(id);
  if (!meta || !rt) return;
  if (meta.conflict?.kind === "modified") rt.snoozedHash = meta.conflict.diskHash;
  patchDoc(id, { conflict: null });
  // diskHash stays at the old version: the next save will report the conflict again.
}

export async function conflictOverwrite(id: string): Promise<void> {
  const meta = docMeta(id);
  if (!meta || meta.conflict?.kind !== "modified") return;
  const seen = meta.conflict.diskHash;
  const ok = await confirmDialog(
    "Nadpisać wersję na dysku?",
    `Wersja pliku „${meta.name}” zapisana przez inny program zostanie zastąpiona zawartością edytora.`,
    "Nadpisz",
    true,
  );
  if (ok) await saveDoc(id, { overwriteHash: seen });
}

export function conflictSaveAs(id: string): Promise<boolean> {
  return saveDoc(id, { as: true });
}

// ---------------------------------------------------------------------------------------
// Tree integration

/** Updates open documents after a path was renamed inside the app. */
export function applyPathRename(oldPath: string, newPath: string): void {
  const ok = pathKey(oldPath)!;
  for (const d of getApp().docs) {
    const k = pathKey(d.path);
    if (!k || !d.path) continue;
    if (k === ok) patchDoc(d.id, { path: newPath, name: basename(newPath) });
    else if (k.startsWith(ok + pathSep(ok))) {
      const np = newPath + d.path.slice(oldPath.length);
      patchDoc(d.id, { path: np, name: basename(np) });
    }
  }
  syncWatches();
  scheduleSessionSave();
}

// ---------------------------------------------------------------------------------------
// Watches and asset roots

let watchTimer: number | undefined;
export function syncWatches(): void {
  clearTimeout(watchTimer);
  {
    const { docs, workspace } = getApp();
    const roots = docs.filter((d) => d.path).map((d) => dirname(d.path!));
    void api.setAssetRoots(workspace ? [workspace, ...roots] : roots).catch(() => {});
  }
  watchTimer = window.setTimeout(() => {
    const { docs, workspace } = getApp();
    const dirs = new Map<string, string>();
    for (const d of docs) if (d.path) dirs.set(pathKey(dirname(d.path))!, dirname(d.path));
    const list = [...dirs.values()];
    void api.watchSet(list, workspace).catch(() => {});
  }, 150);
}

/** Dismisses an informational notice (encoding info, recovery info). */
export function patchNotice(id: string): void {
  const m = docMeta(id);
  if (!m) return;
  patchDoc(id, { notice: null, conflict: m.conflict?.kind === "recovered" ? null : m.conflict });
}

export function textOf(id: string): string {
  return docState(id)?.doc.toString() ?? "";
}

export function editorStateOf(id: string): EditorState | null {
  return docState(id);
}

