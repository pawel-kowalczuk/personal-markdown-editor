// URL policy for links and images in previewed documents.

export type LinkKind = "external" | "mailto" | "anchor" | "local" | "blocked";

const SCHEME = /^([a-zA-Z][a-zA-Z0-9+.-]*):/;

/** Strips characters browsers ignore in schemes (tabs, newlines, control chars). */
function normalizeForScheme(url: string): string {
  return url.replace(/[\u0000-\u0020\u007f-\u009f]/g, "");
}

export function classifyUrl(url: string): LinkKind {
  const u = normalizeForScheme(url);
  if (!u) return "blocked";
  if (u.startsWith("#")) return "anchor";
  if (u.startsWith("//")) return "external";
  const m = SCHEME.exec(u);
  if (m) {
    const scheme = m[1].toLowerCase();
    if (scheme === "http" || scheme === "https") return "external";
    if (scheme === "mailto") return "mailto";
    // Windows drive letter ("C:\...") is a local path, not a scheme.
    if (scheme.length === 1 && /^[a-zA-Z]:[\\/]/.test(u)) return "local";
    return "blocked"; // javascript:, vbscript:, data:, file:, custom protocols...
  }
  return "local";
}

export interface ImageContext {
  /** Directory of the current document (null for unsaved documents). */
  docDir: string | null;
  /** Remote image URLs the user explicitly chose to load. */
  allowedRemote?: Set<string>;
}

export type ImageResolution =
  | { kind: "ok"; src: string }
  | { kind: "remote"; src: string }
  | { kind: "unsaved" }
  | { kind: "blocked" };

const DATA_IMAGE = /^data:image\/(png|jpe?g|gif|webp|bmp|avif|svg\+xml)[;,]/i;

export function isWindowsAbsolute(p: string): boolean {
  return /^[a-zA-Z]:[\\/]/.test(p) || /^\\\\[^\\]/.test(p);
}

/** POSIX (macOS) absolute path. The app gets such paths only on macOS. */
export function isPosixAbsolute(p: string): boolean {
  return p.startsWith("/") && !p.startsWith("//");
}

/** Path separator used by a path: "/" for POSIX paths, "\" for Windows paths. */
export function pathSep(p: string | null | undefined): "/" | "\\" {
  return p && isPosixAbsolute(p) ? "/" : "\\";
}

/**
 * Comparison key of a path. Windows: case-insensitive with "\" separators.
 * macOS: the path as is (APFS volumes may be case-sensitive), without a trailing "/".
 */
export function pathKey(p: string | null): string | null {
  if (!p) return null;
  if (isPosixAbsolute(p)) return p.length > 1 ? p.replace(/\/+$/, "") || "/" : p;
  return p.replace(/\//g, "\\").replace(/\\+$/, "").toLowerCase();
}

/** Joins and normalizes a path, resolving "." and "..". */
export function joinPath(dir: string, rel: string): string {
  // POSIX only when the base is a POSIX path; Windows behaviour is unchanged.
  if (isPosixAbsolute(dir) && !isWindowsAbsolute(rel)) {
    const parts = (isPosixAbsolute(rel) ? rel : `${dir}/${rel}`).replace(/\\/g, "/").split("/");
    const out: string[] = [];
    for (const p of parts) {
      if (p === "" || p === ".") continue;
      if (p === "..") out.pop();
      else out.push(p);
    }
    return "/" + out.join("/");
  }
  const parts = (isWindowsAbsolute(rel) ? rel : `${dir}\\${rel}`).replace(/\//g, "\\").split("\\");
  const out: string[] = [];
  for (const p of parts) {
    if (p === "." || (p === "" && out.length > 0)) continue;
    if (p === "..") {
      if (out.length > 1) out.pop();
      continue;
    }
    out.push(p);
  }
  return out.join("\\");
}

export function dirname(p: string): string {
  const i = Math.max(p.lastIndexOf("\\"), p.lastIndexOf("/"));
  if (i === 0 && isPosixAbsolute(p) && p.length > 1) return "/";
  return i <= 0 ? p : p.slice(0, i);
}

export function basename(p: string): string {
  const i = Math.max(p.lastIndexOf("\\"), p.lastIndexOf("/"));
  return i < 0 ? p : p.slice(i + 1);
}

// Tauri serves custom protocols as http://<scheme>.localhost on Windows (WebView2)
// and as <scheme>://localhost on macOS (WKWebView).
const ASSET_BASE = /Mac/i.test(typeof navigator !== "undefined" ? `${navigator.platform ?? ""} ${navigator.userAgent ?? ""}` : "") ? "mdasset://localhost/" : "http://mdasset.localhost/";

export function assetUrl(absPath: string): string {
  return `${ASSET_BASE}${encodeURIComponent(absPath)}`;
}

export function isAssetUrl(src: string): boolean {
  return src.startsWith("http://mdasset.localhost/") || src.startsWith("mdasset://localhost/");
}

/** Resolves a local (relative or absolute) link target to an absolute path, or null. */
export function resolveLocalPath(url: string, docDir: string | null): string | null {
  let path = url.split("#")[0].split("?")[0];
  try {
    path = decodeURIComponent(path);
  } catch {
    /* keep raw */
  }
  if (!path) return null;
  if (isWindowsAbsolute(path)) return joinPath("", path);
  // On macOS an absolute link ("/Users/…") is a file system path.
  if (docDir && isPosixAbsolute(docDir) && isPosixAbsolute(path)) return joinPath("/", path);
  if (!docDir) return null;
  return joinPath(docDir, path);
}

export function resolveImage(url: string, ctx: ImageContext): ImageResolution {
  const u = normalizeForScheme(url);
  if (!u) return { kind: "blocked" };
  if (DATA_IMAGE.test(u)) return { kind: "ok", src: u };
  const kind = classifyUrl(u);
  if (kind === "external") {
    const src = u.startsWith("//") ? `https:${u}` : u;
    return ctx.allowedRemote?.has(src) ? { kind: "ok", src } : { kind: "remote", src };
  }
  if (kind !== "local") return { kind: "blocked" };
  const abs = resolveLocalPath(u, ctx.docDir);
  if (!abs) return { kind: "unsaved" };
  return { kind: "ok", src: assetUrl(abs) };
}
