// Application settings: schema, defaults, validation and application to the DOM.
import { BUILTIN_THEMES, DEFAULT_PALETTES, HEX_RE, cssVarName, effectivePalette, isBuiltinTheme, type Palette, type ThemeId } from "./themes";

/** A user theme: a full palette derived from one of the built-in themes. */
export interface CustomTheme {
  id: string;
  name: string;
  base: ThemeId;
  palette: Palette;
}

export interface Fonts {
  ui: string;
  editor: string;
  preview: string;
  uiSize: number;
  editorSize: number;
  previewSize: number;
  editorLineHeight: number;
  previewLineHeight: number;
}

export interface Layout {
  sidebar: boolean;
  editor: boolean;
  preview: boolean;
  outline: boolean;
  sidebarWidth: number;
  /** Editor share of the editor+preview area (0.15–0.85). */
  editorRatio: number;
  /** File tree share of the sidebar height (0.15–0.85). */
  treeRatio: number;
}

export interface Settings {
  version: 1;
  /** Active theme: a built-in id ("deepDark" | "dark") or a custom theme id. */
  theme: string;
  /** Saved modifications of the built-in themes (can be reset to defaults). */
  themeOverrides: Record<ThemeId, Partial<Palette>>;
  customThemes: CustomTheme[];
  fonts: Fonts;
  editor: { wrap: boolean; lineNumbers: boolean };
  sync: { scroll: boolean; selection: boolean };
  restoreSession: boolean;
  layout: Layout;
  recentFiles: string[];
  recentFolders: string[];
}

export const BUNDLED_FONTS = ["Inter", "JetBrains Mono"];
/** Fonts offered for the source editor (bundled ones first). */
export const EDITOR_BUNDLED_FONTS = ["JetBrains Mono", "Inter"];

export const DEFAULT_SETTINGS: Settings = {
  version: 1,
  theme: "deepDark",
  themeOverrides: { deepDark: {}, dark: {} },
  customThemes: [],
  fonts: {
    ui: "Inter",
    editor: "JetBrains Mono",
    preview: "Inter",
    uiSize: 13,
    editorSize: 14,
    previewSize: 15,
    editorLineHeight: 1.6,
    previewLineHeight: 1.65,
  },
  editor: { wrap: true, lineNumbers: true },
  sync: { scroll: true, selection: true },
  restoreSession: true,
  layout: { sidebar: true, editor: true, preview: true, outline: true, sidebarWidth: 260, editorRatio: 0.5, treeRatio: 0.6 },
  recentFiles: [],
  recentFolders: [],
};

export const LIMITS = {
  uiSize: [10, 20],
  editorSize: [9, 32],
  previewSize: [9, 32],
  editorLineHeight: [1, 2.5],
  previewLineHeight: [1, 2.5],
  sidebarWidth: [160, 640],
  editorRatio: [0.15, 0.85],
  treeRatio: [0.15, 0.85],
} as const;

function num(v: unknown, def: number, [min, max]: readonly [number, number]): number {
  return typeof v === "number" && Number.isFinite(v) ? Math.min(max, Math.max(min, v)) : def;
}
function bool(v: unknown, def: boolean): boolean {
  return typeof v === "boolean" ? v : def;
}
export function sanitizeFontName(v: unknown, def: string): string {
  if (typeof v !== "string") return def;
  const s = v.replace(/["';{}<>\\]/g, "").trim();
  return s.length > 0 && s.length <= 64 ? s : def;
}
function strList(v: unknown, max = 15): string[] {
  return Array.isArray(v) ? v.filter((x): x is string => typeof x === "string" && x.length < 1024).slice(0, max) : [];
}
function palette(v: unknown, theme: ThemeId): Partial<Palette> {
  const out: Partial<Palette> = {};
  if (typeof v !== "object" || v === null) return out;
  for (const k of Object.keys(DEFAULT_PALETTES[theme]) as (keyof Palette)[]) {
    const c = (v as Record<string, unknown>)[k];
    if (typeof c === "string" && HEX_RE.test(c)) out[k] = c;
  }
  return out;
}

export const THEME_NAME_MAX = 40;

export function cleanThemeName(v: unknown): string {
  return typeof v === "string" ? v.replace(/[\u0000-\u001f]/g, "").trim().slice(0, THEME_NAME_MAX) : "";
}

function customThemes(v: unknown): CustomTheme[] {
  if (!Array.isArray(v)) return [];
  const out: CustomTheme[] = [];
  const names = new Set<string>(Object.values(BUILTIN_THEMES).map((n) => n.toLowerCase()));
  for (const t of v.slice(0, 50)) {
    if (!t || typeof t !== "object") continue;
    const id = typeof t.id === "string" && /^c_[a-z0-9]{1,24}$/.test(t.id) ? t.id : null;
    const name = cleanThemeName(t.name);
    if (!id || !name || names.has(name.toLowerCase()) || out.some((x) => x.id === id)) continue;
    const base: ThemeId = isBuiltinTheme(t.base) ? t.base : "deepDark";
    names.add(name.toLowerCase());
    out.push({ id, name, base, palette: effectivePalette(base, palette(t.palette, base)) });
  }
  return out;
}

/** Validates untrusted settings data; anything invalid falls back to defaults. */
export function normalizeSettings(raw: unknown): Settings {
  const d = DEFAULT_SETTINGS;
  const r = (typeof raw === "object" && raw !== null ? raw : {}) as Record<string, any>;
  const f = (r.fonts ?? {}) as Record<string, unknown>;
  const l = (r.layout ?? {}) as Record<string, unknown>;
  const ov = (r.themeOverrides ?? {}) as Record<string, unknown>;
  const s: Settings = {
    version: 1,
    theme: d.theme,
    themeOverrides: { deepDark: palette(ov.deepDark, "deepDark"), dark: palette(ov.dark, "dark") },
    customThemes: customThemes(r.customThemes),
    fonts: {
      ui: sanitizeFontName(f.ui, d.fonts.ui),
      editor: sanitizeFontName(f.editor, d.fonts.editor),
      preview: sanitizeFontName(f.preview, d.fonts.preview),
      uiSize: num(f.uiSize, d.fonts.uiSize, LIMITS.uiSize),
      editorSize: num(f.editorSize, d.fonts.editorSize, LIMITS.editorSize),
      previewSize: num(f.previewSize, d.fonts.previewSize, LIMITS.previewSize),
      editorLineHeight: num(f.editorLineHeight, d.fonts.editorLineHeight, LIMITS.editorLineHeight),
      previewLineHeight: num(f.previewLineHeight, d.fonts.previewLineHeight, LIMITS.previewLineHeight),
    },
    editor: { wrap: bool(r.editor?.wrap, d.editor.wrap), lineNumbers: bool(r.editor?.lineNumbers, d.editor.lineNumbers) },
    sync: { scroll: bool(r.sync?.scroll, d.sync.scroll), selection: bool(r.sync?.selection, d.sync.selection) },
    restoreSession: bool(r.restoreSession, d.restoreSession),
    layout: {
      sidebar: bool(l.sidebar, d.layout.sidebar),
      editor: bool(l.editor, d.layout.editor),
      preview: bool(l.preview, d.layout.preview),
      outline: bool(l.outline, d.layout.outline),
      sidebarWidth: num(l.sidebarWidth, d.layout.sidebarWidth, LIMITS.sidebarWidth),
      editorRatio: num(l.editorRatio, d.layout.editorRatio, LIMITS.editorRatio),
      treeRatio: num(l.treeRatio, d.layout.treeRatio, LIMITS.treeRatio),
    },
    recentFiles: strList(r.recentFiles),
    recentFolders: strList(r.recentFolders),
  };
  if (typeof r.theme === "string" && (isBuiltinTheme(r.theme) || s.customThemes.some((t) => t.id === r.theme))) s.theme = r.theme;
  // Never allow a layout where neither editor nor preview is visible.
  if (!s.layout.editor && !s.layout.preview) s.layout.editor = true;
  return s;
}

function fontStack(name: string, mono: boolean): string {
  const fallback = mono ? `"JetBrains Mono", Consolas, "Cascadia Mono", Menlo, monospace` : `Inter, "Segoe UI", -apple-system, system-ui, sans-serif`;
  return `"${name}", ${fallback}`;
}

/** Saved palette of a theme (built-in with its overrides, or a custom theme). */
export function themePalette(s: Settings, id: string): Palette {
  if (isBuiltinTheme(id)) return effectivePalette(id, s.themeOverrides[id]);
  const c = s.customThemes.find((t) => t.id === id);
  return c ? { ...c.palette } : effectivePalette("deepDark", s.themeOverrides.deepDark);
}

export function themeName(s: Settings, id: string): string {
  if (isBuiltinTheme(id)) return BUILTIN_THEMES[id];
  return s.customThemes.find((t) => t.id === id)?.name ?? id;
}

export function themeList(s: Settings): { id: string; name: string; builtin: boolean }[] {
  return [
    ...(Object.keys(BUILTIN_THEMES) as ThemeId[]).map((id) => ({ id, name: BUILTIN_THEMES[id], builtin: true })),
    ...s.customThemes.map((t) => ({ id: t.id, name: t.name, builtin: false })),
  ];
}

/** Applies theme colours and typography as CSS custom properties on :root.
 *  `livePalette` (unsaved colour edits of the active theme) takes precedence. */
export function applySettingsToDom(s: Settings, root: HTMLElement = document.documentElement, livePalette?: Palette | null): void {
  const pal = livePalette ?? themePalette(s, s.theme);
  for (const [k, v] of Object.entries(pal)) root.style.setProperty(cssVarName(k), v);
  root.style.setProperty("--font-ui", fontStack(s.fonts.ui, false));
  root.style.setProperty("--font-editor", fontStack(s.fonts.editor, true));
  root.style.setProperty("--font-preview", fontStack(s.fonts.preview, false));
  root.style.setProperty("--ui-size", `${s.fonts.uiSize}px`);
  root.style.setProperty("--editor-size", `${s.fonts.editorSize}px`);
  root.style.setProperty("--preview-size", `${s.fonts.previewSize}px`);
  root.style.setProperty("--editor-line-height", String(s.fonts.editorLineHeight));
  root.style.setProperty("--preview-line-height", String(s.fonts.previewLineHeight));
  root.dataset.theme = isBuiltinTheme(s.theme) ? s.theme : s.customThemes.find((t) => t.id === s.theme)?.base ?? "deepDark";
}

export function pushRecent(list: string[], item: string, max = 12): string[] {
  const key = item.toLowerCase();
  return [item, ...list.filter((x) => x.toLowerCase() !== key)].slice(0, max);
}
