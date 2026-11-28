// Central design tokens. Every colour used by the UI comes from here and is exposed as a
// CSS custom property (`--<kebab-name>`); components only reference the variables.

export type ThemeId = "deepDark" | "dark";

export const BUILTIN_THEMES: Record<ThemeId, string> = { deepDark: "Deep Dark", dark: "Dark" };
/** @deprecated use BUILTIN_THEMES */
export const THEME_NAMES = BUILTIN_THEMES;

export function isBuiltinTheme(id: unknown): id is ThemeId {
  return id === "deepDark" || id === "dark";
}

export function samePalette(a: Palette, b: Palette): boolean {
  return (Object.keys(a) as (keyof Palette)[]).every((k) => a[k].toUpperCase() === b[k].toUpperCase());
}

export interface Palette {
  uiBg: string;
  sidebarBg: string;
  editorBg: string;
  previewBg: string;
  border: string;
  text: string;
  textMuted: string;
  textStrong: string;
  accent: string;
  selection: string;
  syncHighlight: string;
  tabActive: string;
  hover: string;
  toolActive: string;
  inputBg: string;
  menuBg: string;
  scrollbar: string;
  danger: string;
  warning: string;
  success: string;
  info: string;
  previewText: string;
  previewHeading: string;
  previewLink: string;
  previewCodeBg: string;
  activeLine: string;
  synHeading: string;
  synStrong: string;
  synEmphasis: string;
  synStrike: string;
  synLink: string;
  synUrl: string;
  synCode: string;
  synQuote: string;
  synList: string;
  synMarker: string;
  synKeyword: string;
  synString: string;
  synNumber: string;
  synComment: string;
  synFunction: string;
  synType: string;
  synVariable: string;
  synTag: string;
  synAttr: string;
}

export const DEFAULT_PALETTES: Record<ThemeId, Palette> = {
  deepDark: {
    uiBg: "#151516",
    sidebarBg: "#1A1A1C",
    editorBg: "#19191B",
    previewBg: "#101011",
    border: "#2B2B2E",
    text: "#D1D1D5",
    textMuted: "#929299",
    textStrong: "#EDEDF1",
    accent: "#8278B5",
    selection: "#30465F",
    syncHighlight: "#8278B55C",
    tabActive: "#252527",
    hover: "#2C2C30",
    toolActive: "#302A43",
    inputBg: "#1F1F22",
    menuBg: "#1D1D20",
    scrollbar: "#3A3A40",
    danger: "#E06C75",
    warning: "#D9A95B",
    success: "#7FB685",
    info: "#6FA3D8",
    previewText: "#D1D1D5",
    previewHeading: "#EEEEF3",
    previewLink: "#A99FE3",
    previewCodeBg: "#1A1A1D",
    activeLine: "#1E1E21",
    synHeading: "#B7AEEB",
    synStrong: "#E6E6EB",
    synEmphasis: "#CBA9E0",
    synStrike: "#85858E",
    synLink: "#86B7E8",
    synUrl: "#6E7B98",
    synCode: "#D8AB7E",
    synQuote: "#90AB8D",
    synList: "#A097D8",
    synMarker: "#6F6F79",
    synKeyword: "#C792EA",
    synString: "#A8C48C",
    synNumber: "#E1A472",
    synComment: "#6C6C77",
    synFunction: "#85AAF8",
    synType: "#E2C08D",
    synVariable: "#D1D1D5",
    synTag: "#E07A8A",
    synAttr: "#D9A95B",
  },
  dark: {
    uiBg: "#1C1C1C",
    sidebarBg: "#212121",
    editorBg: "#181818",
    previewBg: "#0F131B",
    border: "#303030",
    text: "#D4D4D4",
    textMuted: "#9B9B9B",
    textStrong: "#EFEFEF",
    accent: "#4F94D4",
    selection: "#264F78",
    syncHighlight: "#4F94D45C",
    tabActive: "#2A2A2A",
    hover: "#2F2F2F",
    toolActive: "#1E3A55",
    inputBg: "#252525",
    menuBg: "#232323",
    scrollbar: "#424242",
    danger: "#F07178",
    warning: "#DDB062",
    success: "#83BD86",
    info: "#5FA8E6",
    previewText: "#D4D4D4",
    previewHeading: "#EDEDED",
    previewLink: "#6CB6FF",
    previewCodeBg: "#161C28",
    activeLine: "#202020",
    synHeading: "#5FA4E8",
    synStrong: "#ECECEC",
    synEmphasis: "#C586C0",
    synStrike: "#8A8A8A",
    synLink: "#4FC1FF",
    synUrl: "#6A8BA8",
    synCode: "#CE9178",
    synQuote: "#6A9955",
    synList: "#9CDCFE",
    synMarker: "#6B6B6B",
    synKeyword: "#569CD6",
    synString: "#CE9178",
    synNumber: "#B5CEA8",
    synComment: "#6A9955",
    synFunction: "#DCDCAA",
    synType: "#4EC9B0",
    synVariable: "#9CDCFE",
    synTag: "#569CD6",
    synAttr: "#9CDCFE",
  },
};

export interface ColorField {
  key: keyof Palette;
  label: string;
}

export const COLOR_GROUPS: { title: string; fields: ColorField[] }[] = [
  {
    title: "Obszary i tekst",
    fields: [
      { key: "uiBg", label: "Tło interfejsu" },
      { key: "sidebarBg", label: "Panel boczny" },
      { key: "editorBg", label: "Tło edytora" },
      { key: "previewBg", label: "Tło podglądu" },
      { key: "border", label: "Separatory" },
      { key: "text", label: "Tekst" },
      { key: "textMuted", label: "Tekst nieaktywny i ikony" },
      { key: "textStrong", label: "Tekst wyróżniony" },
      { key: "accent", label: "Kolor akcentowy" },
      { key: "selection", label: "Zaznaczenie tekstu" },
      { key: "syncHighlight", label: "Zaznaczenie synchronizowane" },
    ],
  },
  {
    title: "Stany i elementy",
    fields: [
      { key: "tabActive", label: "Aktywna zakładka" },
      { key: "hover", label: "Element pod kursorem" },
      { key: "toolActive", label: "Aktywne narzędzie" },
      { key: "inputBg", label: "Pola formularzy" },
      { key: "menuBg", label: "Menu i okna" },
      { key: "scrollbar", label: "Paski przewijania" },
      { key: "activeLine", label: "Aktywny wiersz edytora" },
      { key: "danger", label: "Błąd" },
      { key: "warning", label: "Ostrzeżenie" },
      { key: "success", label: "Sukces" },
      { key: "info", label: "Informacja" },
    ],
  },
  {
    title: "Podgląd",
    fields: [
      { key: "previewText", label: "Tekst podglądu" },
      { key: "previewHeading", label: "Nagłówki" },
      { key: "previewLink", label: "Linki" },
      { key: "previewCodeBg", label: "Tło kodu" },
    ],
  },
  {
    title: "Składnia Markdown",
    fields: [
      { key: "synHeading", label: "Nagłówki" },
      { key: "synStrong", label: "Pogrubienie" },
      { key: "synEmphasis", label: "Kursywa" },
      { key: "synStrike", label: "Przekreślenie" },
      { key: "synLink", label: "Etykiety linków" },
      { key: "synUrl", label: "Adresy URL" },
      { key: "synCode", label: "Kod" },
      { key: "synQuote", label: "Cytaty" },
      { key: "synList", label: "Znaczniki list" },
      { key: "synMarker", label: "Znaczniki formatowania" },
    ],
  },
  {
    title: "Kolorowanie kodu",
    fields: [
      { key: "synKeyword", label: "Słowa kluczowe" },
      { key: "synString", label: "Ciągi znaków" },
      { key: "synNumber", label: "Liczby" },
      { key: "synComment", label: "Komentarze" },
      { key: "synFunction", label: "Funkcje" },
      { key: "synType", label: "Typy" },
      { key: "synVariable", label: "Zmienne" },
      { key: "synTag", label: "Znaczniki" },
      { key: "synAttr", label: "Atrybuty" },
    ],
  },
];

export const HEX_RE = /^#(?:[0-9a-fA-F]{3}|[0-9a-fA-F]{6}|[0-9a-fA-F]{8})$/;

export function cssVarName(key: string): string {
  return `--${key.replace(/[A-Z]/g, (m) => `-${m.toLowerCase()}`)}`;
}

export function effectivePalette(theme: ThemeId, overrides: Partial<Palette> | undefined): Palette {
  const base = DEFAULT_PALETTES[theme];
  const out = { ...base };
  if (overrides) {
    for (const k of Object.keys(base) as (keyof Palette)[]) {
      const v = overrides[k];
      if (typeof v === "string" && HEX_RE.test(v)) out[k] = v;
    }
  }
  return out;
}
