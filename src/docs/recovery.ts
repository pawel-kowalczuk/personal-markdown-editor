// Periodic working copies of unsaved documents, stored in the app data folder
// (never next to the original files) and offered for recovery after a crash.
import { api, type Encoding, type LineEnding } from "../lib/api";
import { DEFAULT_LINE_ENDING } from "../app/platform";
import { getApp } from "../state/store";
import { docState, runtime } from "./runtime";

export interface RecoveryEntry {
  v: 1;
  id: string;
  path: string | null;
  name: string;
  content: string;
  encoding: Encoding;
  lineEnding: LineEnding;
  /** Disk signature of the version the edits were based on. */
  baseHash: string | null;
  revision: number;
  savedAt: number;
}

const INTERVAL_MS = 3000;
let timer: number | undefined;
const written = new Set<string>();

export async function deleteRecovery(id: string): Promise<void> {
  try {
    await api.recoveryDelete(id);
    written.delete(id);
  } catch {
    /* ignore */
  }
}

export async function writeRecoveryNow(): Promise<void> {
  for (const d of getApp().docs) {
    const rt = runtime.get(d.id);
    if (!rt || !d.dirty || rt.revision === rt.recoveryRevision) continue;
    const st = docState(d.id);
    if (!st) continue;
    const entry: RecoveryEntry = {
      v: 1,
      id: d.id,
      path: d.path,
      name: d.name,
      content: st.doc.toString(),
      encoding: d.encoding,
      lineEnding: d.lineEnding,
      baseHash: rt.diskHash,
      revision: rt.revision,
      savedAt: Date.now(),
    };
    const rev = rt.revision;
    try {
      await api.recoveryWrite(d.id, JSON.stringify(entry));
      rt.recoveryRevision = rev;
      written.add(d.id);
    } catch {
      /* next tick retries */
    }
  }
}

export function startRecoveryTimer(): void {
  clearInterval(timer);
  timer = window.setInterval(() => void writeRecoveryNow(), INTERVAL_MS);
}

export function parseRecovery(raw: string): RecoveryEntry | null {
  try {
    const e = JSON.parse(raw);
    if (e && e.v === 1 && typeof e.id === "string" && typeof e.content === "string" && typeof e.name === "string") {
      return {
        v: 1,
        id: e.id,
        path: typeof e.path === "string" ? e.path : null,
        name: e.name,
        content: e.content,
        encoding: ["utf8", "utf8-bom", "utf16le", "utf16be", "windows1250"].includes(e.encoding) ? e.encoding : "utf8",
        lineEnding: e.lineEnding === "lf" || e.lineEnding === "crlf" ? e.lineEnding : DEFAULT_LINE_ENDING,
        baseHash: typeof e.baseHash === "string" ? e.baseHash : null,
        revision: Number(e.revision) || 0,
        savedAt: Number(e.savedAt) || 0,
      };
    }
  } catch {
    /* corrupted copy: ignored */
  }
  return null;
}

export async function listRecovery(): Promise<RecoveryEntry[]> {
  const raw = await api.recoveryList().catch(() => [] as string[]);
  return raw.map(parseRecovery).filter((e): e is RecoveryEntry => !!e).sort((a, b) => b.savedAt - a.savedAt);
}
