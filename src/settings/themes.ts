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
  tooltipBg: string;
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
    tooltipBg: "#303036",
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
    tooltipBg: "#383838",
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
  /** Where the colour is used (shown as a tooltip on the colour name). */
  hint: string;
}

export interface ColorGroup {
  title: string;
  /** Short description of the area (tooltip on the group title). */
  hint: string;
  fields: ColorField[];
}

/** Colour settings grouped by the area of the window where they are used. */
export const COLOR_GROUPS: ColorGroup[] = [
  {
    title: "Interfejs aplikacji",
    hint: "Menu, pasek narzędzi, zakładki, panel boczny, pasek stanu, okna i przyciski.",
    fields: [
      { key: "uiBg", label: "Tło interfejsu", hint: "Tło menu, paska narzędzi, paska zakładek i paska stanu." },
      { key: "sidebarBg", label: "Panel boczny", hint: "Tło lewego panelu z drzewem plików i strukturą dokumentu." },
      { key: "border", label: "Separatory i obramowania", hint: "Linie między panelami i paskami, obramowania pól, przycisków, okien, tabel i bloków kodu oraz linie pod nagłówkami w podglądzie." },
      { key: "textMuted", label: "Tekst nieaktywny i ikony", hint: "Ikony paska narzędzi, nazwy nieaktywnych zakładek, opisy, podpisy pól, numery wierszy edytora i tekst paska stanu." },
      { key: "accent", label: "Kolor akcentowy", hint: "Pasek nad aktywną zakładką, główne przyciski (np. „Zapisz”), zaznaczone pola wyboru i checkboxy, ramka elementu z fokusem, separator panelu podczas przeciągania, lewa krawędź cytatów w podglądzie." },
      { key: "tabActive", label: "Aktywna zakładka", hint: "Tło zakładki aktualnie otwartego dokumentu." },
      { key: "hover", label: "Element pod kursorem", hint: "Tło przycisku, pozycji menu, pliku w drzewie lub zakładki po najechaniu myszą." },
      { key: "toolActive", label: "Element aktywny / zaznaczony", hint: "Tło włączonego narzędzia (np. synchronizacji), zaznaczonego pliku w drzewie, bieżącej sekcji w strukturze dokumentu i wybranej strony ustawień." },
      { key: "inputBg", label: "Pola i przyciski", hint: "Tło pól tekstowych, list rozwijanych i zwykłych przycisków, także w panelu wyszukiwania edytora." },
      { key: "menuBg", label: "Menu i okna", hint: "Tło rozwijanych menu, menu kontekstowych, okien dialogowych (np. Ustawienia) i powiadomień." },
      { key: "tooltipBg", label: "Tło tooltipów", hint: "Tło podpowiedzi (tooltipów) wyświetlanych po najechaniu kursorem na przyciski, nazwy kolorów i inne elementy. Domyślnie nieco jaśniejsze niż menu i okna, aby podpowiedź odróżniała się od tła." },
      { key: "scrollbar", label: "Paski przewijania", hint: "Uchwyt pasków przewijania we wszystkich panelach." },
    ],
  },
  {
    title: "Tekst i zaznaczenie",
    hint: "Kolory wspólne dla interfejsu i edytora oraz zaznaczenia w obu panelach.",
    fields: [
      { key: "text", label: "Tekst", hint: "Zwykły tekst interfejsu (menu, drzewo, okna) oraz tekst w edytorze. Tekst podglądu ustawia się osobno w grupie „Podgląd dokumentu”." },
      { key: "textStrong", label: "Tekst wyróżniony", hint: "Nazwa aktywnej zakładki, tytuły okien, kursor tekstowy w edytorze oraz pogrubiony tekst w podglądzie." },
      { key: "selection", label: "Zaznaczenie tekstu", hint: "Tło zwykłego zaznaczenia myszą lub klawiaturą w edytorze i w podglądzie." },
      { key: "syncHighlight", label: "Zaznaczenie synchronizowane", hint: "Wyróżnienie w drugim panelu: zaznaczasz tekst w edytorze, a tym kolorem podświetla się ten sam fragment w podglądzie (i odwrotnie). Może być półprzezroczysty." },
    ],
  },
  {
    title: "Edytor",
    hint: "Środkowy panel z tekstem źródłowym Markdown.",
    fields: [
      { key: "editorBg", label: "Tło edytora", hint: "Tło środkowego panelu z tekstem źródłowym." },
      { key: "activeLine", label: "Aktywny wiersz", hint: "Delikatne podświetlenie wiersza, w którym stoi kursor (także przy numerze wiersza)." },
      { key: "synHeading", label: "Nagłówki", hint: "Wiersze nagłówków: # Tytuł, ## Sekcja itd." },
      { key: "synStrong", label: "Pogrubienie", hint: "Tekst między ** **." },
      { key: "synEmphasis", label: "Kursywa", hint: "Tekst między * * lub _ _." },
      { key: "synStrike", label: "Przekreślenie", hint: "Tekst między ~~ ~~." },
      { key: "synLink", label: "Etykiety linków", hint: "Widoczny tekst linku w nawiasach kwadratowych: [etykieta](adres)." },
      { key: "synUrl", label: "Adresy URL", hint: "Adres linku lub obrazu w nawiasach okrągłych: [etykieta](adres)." },
      { key: "synCode", label: "Kod w tekście", hint: "Fragmenty w `pojedynczych` grawisach oraz treść bloków kodu (tam, gdzie nie działa kolorowanie składni z grupy „Bloki kodu”)." },
      { key: "synQuote", label: "Cytaty", hint: "Wiersze cytatów zaczynające się od >." },
      { key: "synList", label: "Znaczniki list", hint: "Znaki -, *, + i numery 1. na początku elementów listy." },
      { key: "synMarker", label: "Znaczniki formatowania", hint: "Same znaki składni: # nagłówków, ** i * wokół wyróżnień, ``` bloków kodu, nawiasy linków, linie ---." },
    ],
  },
  {
    title: "Podgląd dokumentu",
    hint: "Prawy panel z dokumentem sformatowanym tak, jak będzie wyglądał.",
    fields: [
      { key: "previewBg", label: "Tło podglądu", hint: "Tło prawego panelu z sformatowanym dokumentem." },
      { key: "previewText", label: "Tekst", hint: "Zwykły tekst akapitów, list i tabel w podglądzie." },
      { key: "previewHeading", label: "Nagłówki", hint: "Nagłówki H1–H6 w podglądzie." },
      { key: "previewLink", label: "Linki", hint: "Klikalne linki w podglądzie." },
      { key: "previewCodeBg", label: "Tło kodu i tabel", hint: "Tło bloków kodu, kodu w tekście, nagłówków tabel, cytatów i klawiszy <kbd> w podglądzie." },
    ],
  },
  {
    title: "Bloki kodu (edytor i podgląd)",
    hint: "Kolorowanie kodu programów wstawionego w blokach ``` z podanym językiem – działa w edytorze i w podglądzie.",
    fields: [
      { key: "synKeyword", label: "Słowa kluczowe", hint: "Np. function, const, if, return, class." },
      { key: "synString", label: "Ciągi znaków", hint: "Tekst w cudzysłowach: \"...\", '...'." },
      { key: "synNumber", label: "Liczby", hint: "Liczby oraz wartości true, false, null." },
      { key: "synComment", label: "Komentarze", hint: "Komentarze w kodzie, np. // komentarz, # komentarz." },
      { key: "synFunction", label: "Funkcje", hint: "Nazwy funkcji i metod." },
      { key: "synType", label: "Typy", hint: "Nazwy typów i klas." },
      { key: "synVariable", label: "Zmienne", hint: "Nazwy zmiennych i właściwości." },
      { key: "synTag", label: "Znaczniki", hint: "Nazwy znaczników HTML/XML, np. div, span." },
      { key: "synAttr", label: "Atrybuty", hint: "Atrybuty znaczników HTML/XML, np. class, href." },
    ],
  },
  {
    title: "Komunikaty",
    hint: "Kolory powiadomień i ostrzeżeń.",
    fields: [
      { key: "danger", label: "Błąd", hint: "Komunikaty o błędach, konflikt z plikiem na dysku, usunięty plik, przycisk „Usuń”." },
      { key: "warning", label: "Ostrzeżenie", hint: "Status „Niezapisane zmiany”, pasek konfliktu, dopasowania wyszukiwania w edytorze, wyróżnienie <mark> w podglądzie." },
      { key: "success", label: "Sukces", hint: "Powiadomienia o udanej operacji." },
      { key: "info", label: "Informacja", hint: "Powiadomienia i paski informacyjne (np. o kodowaniu pliku lub odzyskanej kopii)." },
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
