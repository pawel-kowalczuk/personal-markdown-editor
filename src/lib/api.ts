// Typed wrappers around the Rust commands (the only way the UI touches the file system).
import { invoke } from "@tauri-apps/api/core";

export type Encoding = "utf8" | "utf8-bom" | "utf16le" | "utf16be" | "windows1250";
export type LineEnding = "lf" | "crlf";

export interface ReadResult {
  path: string;
  content: string;
  encoding: Encoding;
  lineEnding: LineEnding;
  mixedLineEndings: boolean;
  hash: string;
  readonly: boolean;
  size: number;
  mtime: number;
}

export interface FileStatus {
  exists: boolean;
  hash: string | null;
  readonly: boolean;
  size: number;
  mtime: number;
}

export interface SaveOk {
  path: string;
  hash: string;
  mtime: number;
  written: boolean;
}

export interface FsError {
  kind: "conflict" | "exists" | "missing" | "readonly" | "locked" | "notfound" | "encoding" | "binary" | "isdir" | "io" | "trash";
  message: string;
  diskHash: string | null;
}

export type Expect = { type: "any" } | { type: "missing" } | { type: "hash"; hash: string };

export interface Entry {
  name: string;
  path: string;
  isDir: boolean;
  isLink: boolean;
}

export interface AppInfo {
  version: string;
  dataDir: string;
  testMode: boolean;
}

export function isFsError(e: unknown): e is FsError {
  return typeof e === "object" && e !== null && "kind" in e && "message" in e;
}

export function errorMessage(e: unknown): string {
  if (isFsError(e)) return e.message;
  if (e instanceof Error) return e.message;
  return String(e);
}

export const api = {
  readFile: (path: string) => invoke<ReadResult>("read_file", { path }),
  fileStatus: (path: string, withHash: boolean) => invoke<FileStatus>("file_status", { path, withHash }),
  saveFile: (path: string, content: string, encoding: Encoding, lineEnding: LineEnding, expect: Expect) =>
    invoke<SaveOk>("save_file", { path, content, encoding, lineEnding, expect }),
  canonicalPath: (path: string) => invoke<string>("canonical_path", { path }),
  pathKind: (path: string) => invoke<"dir" | "file" | "none">("path_kind", { path }),
  listDir: (path: string) => invoke<Entry[]>("list_dir", { path }),
  searchFiles: (root: string, query: string, limit = 500) => invoke<Entry[]>("search_files", { root, query, limit }),
  createFile: (dir: string, name: string) => invoke<string>("create_file", { dir, name }),
  createDir: (dir: string, name: string) => invoke<string>("create_dir", { dir, name }),
  renamePath: (path: string, newName: string) => invoke<string>("rename_path", { path, newName }),
  deleteToTrash: (path: string) => invoke<void>("delete_to_trash", { path }),
  deletePermanently: (path: string) => invoke<void>("delete_permanently", { path }),
  watchSet: (dirs: string[], recursiveRoot: string | null) => invoke<string[]>("watch_set", { dirs, recursiveRoot }),
  storeLoad: (name: "settings" | "session") => invoke<string | null>("store_load", { name }),
  storeSave: (name: "settings" | "session", content: string) => invoke<void>("store_save", { name, content }),
  storeQuarantine: (name: "settings" | "session") => invoke<void>("store_quarantine", { name }),
  recoveryWrite: (id: string, content: string) => invoke<void>("recovery_write", { id, content }),
  recoveryList: () => invoke<string[]>("recovery_list"),
  recoveryDelete: (id: string) => invoke<void>("recovery_delete", { id }),
  appInfo: () => invoke<AppInfo>("app_info"),
  setAssetRoots: (paths: string[]) => invoke<void>("set_asset_roots", { paths }),
  frontendReady: () => invoke<string[]>("frontend_ready"),
  showMainWindow: () => invoke<void>("show_main_window"),
  listSystemFonts: () => invoke<string[]>("list_system_fonts"),
};
