// Settings and session persistence (JSON in the app data folder, written atomically).
import { api } from "../lib/api";
import { applySettingsToDom, normalizeSettings, type Settings } from "../settings/settings";
import { getApp, setApp } from "../state/store";
import { reconfigureView, runtime, docState } from "../docs/runtime";

let settingsTimer: number | undefined;
let sessionTimer: number | undefined;
let sessionEnabled = false;

export function updateSettings(fn: (s: Settings) => Partial<Settings>): void {
  const cur = getApp().settings;
  const next = normalizeSettings({ ...cur, ...fn(cur) });
  const editorChanged = next.editor.wrap !== cur.editor.wrap || next.editor.lineNumbers !== cur.editor.lineNumbers;
  setApp({ settings: next });
  const draft = getApp().themeDraft;
  applySettingsToDom(next, document.documentElement, draft && draft.themeId === next.theme ? draft.palette : null);
  if (editorChanged) reconfigureView();
  clearTimeout(settingsTimer);
  settingsTimer = window.setTimeout(() => void saveSettingsNow(), 400);
}

export async function saveSettingsNow(): Promise<void> {
  clearTimeout(settingsTimer);
  try {
    await api.storeSave("settings", JSON.stringify(getApp().settings, null, 2));
  } catch {
    /* non-fatal */
  }
}

/** Loads settings; a corrupted file is moved aside and defaults are used. */
export async function loadSettings(): Promise<{ settings: Settings; recovered: boolean }> {
  let raw: string | null = null;
  try {
    raw = await api.storeLoad("settings");
  } catch {
    raw = null;
  }
  if (raw == null) return { settings: normalizeSettings({}), recovered: false };
  try {
    return { settings: normalizeSettings(JSON.parse(raw)), recovered: false };
  } catch {
    await api.storeQuarantine("settings").catch(() => {});
    return { settings: normalizeSettings({}), recovered: true };
  }
}

export interface SessionDoc {
  path: string;
  anchor: number;
  head: number;
  scrollTop: number;
}

export interface Session {
  v: 1;
  workspace: string | null;
  docs: SessionDoc[];
  active: string | null;
  expanded: string[];
}

let expandedProvider: () => string[] = () => [];
export function setExpandedProvider(fn: () => string[]): void {
  expandedProvider = fn;
}

export function buildSession(): Session {
  const { docs, activeId, workspace } = getApp();
  const out: SessionDoc[] = [];
  for (const d of docs) {
    if (!d.path) continue;
    const st = docState(d.id);
    const rt = runtime.get(d.id);
    const sel = st?.selection.main;
    out.push({ path: d.path, anchor: sel?.anchor ?? 0, head: sel?.head ?? 0, scrollTop: rt?.scrollTop ?? 0 });
  }
  const active = docs.find((d) => d.id === activeId)?.path ?? null;
  return { v: 1, workspace, docs: out, active, expanded: expandedProvider().slice(0, 200) };
}

export function enableSessionSaving(): void {
  sessionEnabled = true;
}

export function scheduleSessionSave(): void {
  if (!sessionEnabled) return;
  clearTimeout(sessionTimer);
  sessionTimer = window.setTimeout(() => void saveSessionNow(), 800);
}

export async function saveSessionNow(): Promise<void> {
  if (!sessionEnabled) return;
  clearTimeout(sessionTimer);
  try {
    await api.storeSave("session", JSON.stringify(buildSession()));
  } catch {
    /* non-fatal */
  }
}

export function parseSession(raw: unknown): Session {
  const r = (typeof raw === "object" && raw !== null ? raw : {}) as Record<string, any>;
  const docs: SessionDoc[] = Array.isArray(r.docs)
    ? r.docs
        .filter((d: any) => d && typeof d.path === "string")
        .slice(0, 200)
        .map((d: any) => ({
          path: d.path,
          anchor: Math.max(0, Number(d.anchor) || 0),
          head: Math.max(0, Number(d.head) || 0),
          scrollTop: Math.max(0, Number(d.scrollTop) || 0),
        }))
    : [];
  return {
    v: 1,
    workspace: typeof r.workspace === "string" ? r.workspace : null,
    docs,
    active: typeof r.active === "string" ? r.active : null,
    expanded: Array.isArray(r.expanded) ? r.expanded.filter((x: unknown) => typeof x === "string") : [],
  };
}

export async function loadSession(): Promise<{ session: Session; recovered: boolean }> {
  let raw: string | null = null;
  try {
    raw = await api.storeLoad("session");
  } catch {
    raw = null;
  }
  if (raw == null) return { session: parseSession({}), recovered: false };
  try {
    return { session: parseSession(JSON.parse(raw)), recovered: false };
  } catch {
    await api.storeQuarantine("session").catch(() => {});
    return { session: parseSession({}), recovered: true };
  }
}
