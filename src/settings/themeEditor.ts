// Theme colour editing with explicit saving.
//
// Colour changes made in Settings → Kolory go into a draft palette that is previewed live
// (when the edited theme is the active one) but only written to settings by
// "Zapisz zmiany" / "Zapisz jako nowy motyw". Leaving the settings or switching themes
// with an unsaved draft asks: Zapisz / Odrzuć / Anuluj.
import { getApp, setApp, showDialog } from "../state/store";
import { updateSettings } from "../app/persist";
import { applySettingsToDom, cleanThemeName, themeName, themePalette, type CustomTheme } from "./settings";
import { DEFAULT_PALETTES, isBuiltinTheme, samePalette, type Palette, type ThemeId } from "./themes";

export interface ThemeDraft {
  themeId: string;
  palette: Palette;
}

/** Re-applies theme variables, previewing the draft if it belongs to the active theme. */
export function applyThemeDom(): void {
  const { settings, themeDraft } = getApp();
  applySettingsToDom(settings, document.documentElement, themeDraft && themeDraft.themeId === settings.theme ? themeDraft.palette : null);
}

/** Palette shown in the editor for a theme: the draft if one exists, else the saved one. */
export function editedPalette(themeId: string): Palette {
  const d = getApp().themeDraft;
  return d && d.themeId === themeId ? d.palette : themePalette(getApp().settings, themeId);
}

export function isDraftDirty(): boolean {
  const d = getApp().themeDraft;
  return !!d && !samePalette(d.palette, themePalette(getApp().settings, d.themeId));
}

export function setDraftColor(themeId: string, key: keyof Palette, hex: string): void {
  const base = editedPalette(themeId);
  setApp({ themeDraft: { themeId, palette: { ...base, [key]: hex } } });
  applyThemeDom();
}

/** Built-in themes only: puts the default colours into the draft (saved with "Zapisz zmiany"). */
export function resetDraftToDefaults(themeId: ThemeId): void {
  setApp({ themeDraft: { themeId, palette: { ...DEFAULT_PALETTES[themeId] } } });
  applyThemeDom();
}

export function discardDraft(): void {
  setApp({ themeDraft: null });
  applyThemeDom();
}

function diffFromDefaults(id: ThemeId, p: Palette): Partial<Palette> {
  const def = DEFAULT_PALETTES[id];
  const out: Partial<Palette> = {};
  for (const k of Object.keys(def) as (keyof Palette)[]) if (p[k].toUpperCase() !== def[k].toUpperCase()) out[k] = p[k];
  return out;
}

/** Writes the draft into its theme. */
export function saveDraft(): void {
  const d = getApp().themeDraft;
  if (!d) return;
  if (isBuiltinTheme(d.themeId)) {
    const id = d.themeId;
    updateSettings((s) => ({ themeOverrides: { ...s.themeOverrides, [id]: diffFromDefaults(id, d.palette) } }));
  } else {
    updateSettings((s) => ({ customThemes: s.customThemes.map((t) => (t.id === d.themeId ? { ...t, palette: { ...d.palette } } : t)) }));
  }
  setApp({ themeDraft: null });
  applyThemeDom();
}

/** Validates a theme name; returns an error message or null. */
export function validateThemeName(name: string, exceptId?: string): string | null {
  const n = cleanThemeName(name);
  if (!n) return "Podaj nazwę motywu.";
  const s = getApp().settings;
  const taken = ["Deep Dark", "Dark", ...s.customThemes.filter((t) => t.id !== exceptId).map((t) => t.name)].some((x) => x.toLowerCase() === n.toLowerCase());
  return taken ? "Motyw o tej nazwie już istnieje." : null;
}

function newThemeId(): string {
  return `c_${Date.now().toString(36)}${Math.random().toString(36).slice(2, 6)}`;
}

/**
 * Saves the currently edited palette (draft or saved colours of `sourceId`) as a new
 * custom theme. The source theme is left unchanged; its draft is discarded.
 * Returns the new theme id.
 */
export function saveAsNewTheme(sourceId: string, name: string): string {
  const s = getApp().settings;
  const palette = { ...editedPalette(sourceId) };
  const base: ThemeId = isBuiltinTheme(sourceId) ? sourceId : s.customThemes.find((t) => t.id === sourceId)?.base ?? "deepDark";
  const theme: CustomTheme = { id: newThemeId(), name: cleanThemeName(name), base, palette };
  const activate = s.theme === sourceId;
  updateSettings((cur) => ({ customThemes: [...cur.customThemes, theme], ...(activate ? { theme: theme.id } : {}) }));
  setApp({ themeDraft: null });
  applyThemeDom();
  return theme.id;
}

export function renameTheme(id: string, name: string): void {
  if (isBuiltinTheme(id)) return;
  updateSettings((s) => ({ customThemes: s.customThemes.map((t) => (t.id === id ? { ...t, name: cleanThemeName(name) } : t)) }));
}

/** Deletes a custom theme; if it was active, its base built-in theme becomes active. */
export function deleteTheme(id: string): void {
  if (isBuiltinTheme(id)) return;
  const s = getApp().settings;
  const t = s.customThemes.find((x) => x.id === id);
  if (!t) return;
  if (getApp().themeDraft?.themeId === id) setApp({ themeDraft: null });
  updateSettings((cur) => ({ customThemes: cur.customThemes.filter((x) => x.id !== id), ...(cur.theme === id ? { theme: t.base } : {}) }));
  applyThemeDom();
}

/**
 * Asks what to do with unsaved colour changes. Resolves true when the caller may proceed
 * (changes saved or discarded, or nothing to save) and false on "Anuluj".
 */
export async function resolveUnsavedTheme(context: string): Promise<boolean> {
  if (!isDraftDirty()) {
    if (getApp().themeDraft) discardDraft();
    return true;
  }
  const d = getApp().themeDraft!;
  const r = await showDialog({
    title: "Niezapisane zmiany kolorów",
    message: `Motyw „${themeName(getApp().settings, d.themeId)}” ma niezapisane zmiany kolorów. ${context}`,
    buttons: [
      { id: "save", label: "Zapisz", primary: true },
      { id: "discard", label: "Odrzuć", danger: true },
      { id: "cancel", label: "Anuluj" },
    ],
    cancelId: "cancel",
  });
  if (r.button === "cancel") return false;
  if (r.button === "save") saveDraft();
  else discardDraft();
  return true;
}

/** Switches the active theme, asking about unsaved colour changes first. */
export async function switchTheme(id: string): Promise<boolean> {
  const s = getApp().settings;
  if (s.theme === id) return true;
  if (!isBuiltinTheme(id) && !s.customThemes.some((t) => t.id === id)) return false;
  if (!(await resolveUnsavedTheme("Co zrobić przed przełączeniem motywu?"))) return false;
  updateSettings(() => ({ theme: id }));
  applyThemeDom();
  return true;
}
