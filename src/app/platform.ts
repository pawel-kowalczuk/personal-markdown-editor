// Platform differences visible to the frontend (Windows is the default platform).
//
// Shortcuts are defined once in the "Ctrl+Shift+X" notation, where "Ctrl" means the
// platform's primary modifier: Ctrl on Windows, ⌘ Command on macOS. On macOS the
// physical Control key is written as "Control" (used only for Control+Tab).

const ua = typeof navigator !== "undefined" ? `${navigator.platform ?? ""} ${navigator.userAgent ?? ""}` : "";

/** True in the macOS build (WKWebView). */
export const IS_MAC = /Mac/i.test(ua);

/** Line ending for new documents. */
export const DEFAULT_LINE_ENDING: "lf" | "crlf" = IS_MAC ? "lf" : "crlf";

const MAC_SYMBOLS: Record<string, string> = { Control: "⌃", Alt: "⌥", Shift: "⇧", Ctrl: "⌘" };
const MAC_ORDER = ["Control", "Alt", "Shift", "Ctrl"];
const MAC_KEYS: Record<string, string> = { Tab: "⇥", Enter: "↩", Escape: "⎋", Backspace: "⌫", Delete: "⌦", PageUp: "⇞", PageDown: "⇟" };

/** Converts the internal notation into what the user should see on this platform. */
export function displayKeys(combo: string, mac = IS_MAC): string {
  if (!mac || !combo) return combo;
  const parts = combo.split("+");
  // "Ctrl++" (plus key) splits into empty parts.
  const key = combo.endsWith("++") ? "+" : parts[parts.length - 1];
  const mods = parts.slice(0, combo.endsWith("++") ? -2 : -1);
  const sorted = MAC_ORDER.filter((m) => mods.includes(m)).map((m) => MAC_SYMBOLS[m]);
  return sorted.join("") + (MAC_KEYS[key] ?? key);
}

/** Replaces shortcut mentions inside a sentence, e.g. "(Ctrl+Z)". */
export function displayKeysInText(text: string, mac = IS_MAC): string {
  if (!mac) return text;
  return text.replace(/(?:(?:Ctrl|Alt|Shift)\+)+[A-Za-z0-9,\\]/g, (m) => displayKeys(m, true));
}
export const REVEAL_LABEL = IS_MAC ? "Pokaż w Finderze" : "Pokaż w Eksploratorze";
