// Application start-up, session restore, crash recovery and window lifecycle.
import { listen } from "@tauri-apps/api/event";
import { getCurrentWindow } from "@tauri-apps/api/window";
import { getCurrentWebview } from "@tauri-apps/api/webview";
import { EditorSelection } from "@codemirror/state";
import { api } from "../lib/api";
import { applySettingsToDom } from "../settings/settings";
import { confirmDialog, getApp, patchDoc, setApp, toast } from "../state/store";
import { enableSessionSaving, loadSession, loadSettings, saveSessionNow, saveSettingsNow } from "./persist";
import {
  activateDoc,
  applyToDoc,
  checkAllDocs,
  checkDoc,
  confirmQuit,
  diffChange,
  findByPath,
  newDocument,
  noteRename,
  openFile,
  openFolder,
  openPaths,
  pathKey,
  syncWatches,
} from "../docs/documents";
import { docState, runtime } from "../docs/runtime";
import { deleteRecovery, listRecovery, startRecoveryTimer, writeRecoveryNow, type RecoveryEntry } from "../docs/recovery";
import { notifyTreeChanges, restoreExpanded } from "../ui/Sidebar";
import { installTestHooks } from "./testHooks";
import { IS_MAC } from "./platform";

export interface RecoveryChoice {
  entry: RecoveryEntry;
  status: "same" | "changed" | "missing" | "new";
}

let quitting = false;

export async function startApp(): Promise<void> {
  const info = await api.appInfo().catch(() => ({ version: "1.0.0", dataDir: "", testMode: false }));
  const { settings, recovered: settingsBroken } = await loadSettings();
  setApp({ settings });
  applySettingsToDom(settings);
  // Show the window as soon as the first frame with the theme is painted.
  requestAnimationFrame(() => void api.showMainWindow().catch(() => {}));
  // WKWebView (macOS) runs no animation frames for a window that was never shown, so the
  // frame above would only fire after the backend's 4 s fallback. Show it right after the
  // theme has been applied instead (WebView2 keeps the frame-based timing unchanged).
  if (IS_MAC) setTimeout(() => void api.showMainWindow().catch(() => {}), 0);

  if (__MDE_E2E__ && info.testMode) installTestHooks();

  // Listen first, then drain the queue, so no path given at launch or by a second
  // instance is lost.
  await listen<string[]>("open-paths", (e) => void openPaths(e.payload));
  await listen<{ kind: string; paths: string[] }[]>("fs-events", (e) => handleFsEvents(e.payload));

  let sessionBroken = false;
  if (settings.restoreSession) {
    const { session, recovered } = await loadSession();
    sessionBroken = recovered;
    restoreExpanded(session.expanded);
    if (session.workspace && (await api.pathKind(session.workspace)) === "dir") setApp({ workspace: session.workspace });
    for (const d of session.docs) {
      const id = await openFile(d.path, { activate: false, quiet: true });
      if (!id) continue;
      const rt = runtime.get(id);
      if (!rt) continue;
      const len = rt.state.doc.length;
      rt.state = rt.state.update({ selection: EditorSelection.single(Math.min(d.anchor, len), Math.min(d.head, len)) }).state;
      rt.scrollTop = d.scrollTop;
    }
    const active = session.active ? findByPath(session.active) : undefined;
    const docs = getApp().docs;
    activateDoc(active?.id ?? docs[docs.length - 1]?.id ?? null);
  }

  const pending = await api.frontendReady().catch(() => [] as string[]);
  await openPaths(pending);

  enableSessionSaving();
  void saveSessionNow();
  syncWatches();
  startRecoveryTimer();
  setApp({ ready: true });

  await offerRecovery();

  if (settingsBroken) toast("Plik ustawień był uszkodzony – przywrócono ustawienia domyślne (kopia uszkodzonego pliku została zachowana).", "error", 8000);
  if (sessionBroken) toast("Dane sesji były uszkodzone – rozpoczęto nową sesję.", "error", 8000);

  const win = getCurrentWindow();
  await win.onCloseRequested(async (e) => {
    e.preventDefault();
    if (quitting) return;
    quitting = true;
    try {
      if (!(await confirmQuit())) return;
      await saveSessionNow();
      await saveSettingsNow();
      await win.destroy();
    } finally {
      quitting = false;
    }
  });
  await win.onFocusChanged(({ payload }) => {
    if (payload) void checkAllDocs();
  });

  // Drag & drop of files/folders from Explorer.
  await getCurrentWebview().onDragDropEvent((e) => {
    const p = e.payload;
    if (p.type === "enter" || p.type === "over") setApp({ dropActive: true });
    else if (p.type === "leave") setApp({ dropActive: false });
    else if (p.type === "drop") {
      setApp({ dropActive: false });
      void openPaths(p.paths);
    }
  });

  // Lightweight metadata poll as a safety net for missed watcher events.
  const last = new Map<string, string>();
  setInterval(async () => {
    for (const d of getApp().docs) {
      if (!d.path) continue;
      const st = await api.fileStatus(d.path, false).catch(() => null);
      if (!st) continue;
      const sig = `${st.exists}:${st.size}:${st.mtime}`;
      const prev = last.get(d.id);
      last.set(d.id, sig);
      if (prev !== undefined && prev !== sig) void checkDoc(d.id);
    }
  }, 4000);
}

function handleFsEvents(events: { kind: string; paths: string[] }[]): void {
  const touched = new Set<string>();
  const all: string[] = [];
  let renameFrom: string | null = null;
  for (const ev of events) {
    if (ev.kind === "rename" && ev.paths.length === 2) noteRename(ev.paths[0], ev.paths[1]);
    if (ev.kind === "rename-from" && ev.paths.length === 1) renameFrom = ev.paths[0];
    else if (ev.kind === "rename-to" && ev.paths.length === 1 && renameFrom) {
      noteRename(renameFrom, ev.paths[0]);
      renameFrom = null;
    }
    for (const p of ev.paths) {
      touched.add(pathKey(p)!);
      all.push(p);
    }
  }
  notifyTreeChanges(all);
  for (const d of getApp().docs) {
    if (d.path && touched.has(pathKey(d.path)!)) void checkDoc(d.id);
  }
}

async function offerRecovery(): Promise<void> {
  const entries = await listRecovery();
  if (!entries.length) return;
  const openIds = new Set(getApp().docs.map((d) => d.id));
  const choices: RecoveryChoice[] = [];
  for (const entry of entries) {
    if (openIds.has(entry.id)) continue;
    let status: RecoveryChoice["status"] = "new";
    if (entry.path) {
      const st = await api.fileStatus(entry.path, true).catch(() => null);
      status = !st?.exists ? "missing" : st.hash === entry.baseHash ? "same" : "changed";
    }
    choices.push({ entry, status });
  }
  if (!choices.length) return;
  setApp({ recoveryOpen: true, recoveryEntries: choices });
}

export async function restoreRecovered(selected: RecoveryChoice[], _kept: RecoveryChoice[]): Promise<void> {
  setApp({ recoveryOpen: false });
  for (const { entry, status } of selected) {
    let id: string | null = null;
    if (entry.path && status !== "missing") {
      id = await openFile(entry.path, { quiet: true });
    }
    if (id) {
      const cur = docState(id)!.doc.toString();
      const ch = diffChange(cur, entry.content);
      if (ch) applyToDoc(id, { changes: ch, userEvent: "recovery" });
      const rt = runtime.get(id)!;
      // Edits were based on baseHash: if the file changed since, saving reports a conflict.
      rt.diskHash = entry.baseHash ?? rt.diskHash;
      patchDoc(id, { conflict: { kind: "recovered", diskChanged: status === "changed", missing: false }, dirty: true });
    } else {
      id = newDocument(entry.content, { name: entry.name });
      const rt = runtime.get(id)!;
      if (entry.path) {
        rt.forceDirty = true;
        patchDoc(id, { path: entry.path, name: entry.name, encoding: entry.encoding, lineEnding: entry.lineEnding, dirty: true, conflict: { kind: "recovered", diskChanged: false, missing: true } });
      }
    }
    const rt = runtime.get(id)!;
    rt.recoveryRevision = -1;
    await writeRecoveryNow();
    if (entry.id !== id) await deleteRecovery(entry.id);
    activateDoc(id);
  }
  syncWatches();
}

export async function discardRecovered(entries: RecoveryChoice[]): Promise<void> {
  const ok = await confirmDialog(
    "Odrzucić kopie robocze?",
    `Kopie robocze (${entries.length}) zostaną trwale usunięte. Oryginalne pliki na dysku nie zostaną zmienione.`,
    "Odrzuć kopie",
    true,
  );
  if (!ok) return;
  for (const e of entries) await deleteRecovery(e.entry.id);
  setApp({ recoveryOpen: false });
}

export { openFolder };
