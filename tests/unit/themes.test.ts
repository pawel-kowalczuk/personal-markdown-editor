import { describe, it, expect, beforeEach } from "vitest";
import { normalizeSettings, themeList, themePalette, DEFAULT_SETTINGS } from "../../src/settings/settings";
import { COLOR_GROUPS, DEFAULT_PALETTES } from "../../src/settings/themes";
import { getApp, setApp } from "../../src/state/store";
import {
  deleteTheme,
  discardDraft,
  editedPalette,
  isDraftDirty,
  renameTheme,
  resetDraftToDefaults,
  resolveUnsavedTheme,
  saveAsNewTheme,
  saveDraft,
  setDraftColor,
  switchTheme,
  validateThemeName,
} from "../../src/settings/themeEditor";

const cssVar = (n: string) => document.documentElement.style.getPropertyValue(n);

beforeEach(() => {
  setApp({ settings: normalizeSettings({}), themeDraft: null, dialogs: [] });
});

/** Answers the next confirmation dialog shown by the theme editor. */
function answerNextDialog(button: string) {
  const unsub = setInterval(() => {
    const d = getApp().dialogs.at(-1);
    if (d) {
      clearInterval(unsub);
      d.resolve({ button, values: {} });
    }
  }, 1);
}

describe("colour groups", () => {
  it("every palette colour appears exactly once, grouped by window area, with a hint", () => {
    const keys = COLOR_GROUPS.flatMap((g) => g.fields.map((f) => f.key));
    expect([...keys].sort()).toEqual(Object.keys(DEFAULT_PALETTES.deepDark).sort());
    expect(new Set(keys).size).toBe(keys.length);
    expect(COLOR_GROUPS.map((g) => g.title)).toEqual(["Interfejs aplikacji", "Tekst i zaznaczenie", "Edytor", "Podgląd dokumentu", "Bloki kodu (edytor i podgląd)", "Komunikaty"]);
    for (const g of COLOR_GROUPS) {
      expect(g.hint.length).toBeGreaterThan(10);
      for (const f of g.fields) expect(f.hint.length, f.key).toBeGreaterThan(10);
    }
  });
});

describe("settings model", () => {
  it("1.0.x settings stay valid; custom themes validated", () => {
    const s = normalizeSettings({
      theme: "c_abc",
      themeOverrides: { dark: { accent: "#123456" } },
      customThemes: [
        { id: "c_abc", name: "  Mój motyw ", base: "dark", palette: { accent: "#ABCDEF", uiBg: "zly" } },
        { id: "c_dup", name: "mój MOTYW", base: "dark", palette: {} },
        { id: "bad id", name: "X", base: "dark" },
        { id: "c_x", name: "Dark", base: "dark" },
      ],
    });
    expect(s.customThemes.map((t) => t.name)).toEqual(["Mój motyw"]);
    expect(s.theme).toBe("c_abc");
    expect(s.customThemes[0].palette.accent).toBe("#ABCDEF");
    expect(s.customThemes[0].palette.uiBg).toBe(DEFAULT_PALETTES.dark.uiBg);
    expect(normalizeSettings({ theme: "c_missing" }).theme).toBe("deepDark");
    expect(themeList(s).map((t) => [t.name, t.builtin])).toEqual([["Deep Dark", true], ["Dark", true], ["Mój motyw", false]]);
    expect(themePalette(s, "dark").accent).toBe("#123456");
  });
});

describe("theme editing with explicit save", () => {
  it("edits are previewed live but not saved until 'Zapisz zmiany'", () => {
    setDraftColor("deepDark", "accent", "#FF0000");
    expect(cssVar("--accent")).toBe("#FF0000");
    expect(getApp().settings.themeOverrides.deepDark.accent).toBeUndefined();
    expect(isDraftDirty()).toBe(true);
    saveDraft();
    expect(getApp().settings.themeOverrides.deepDark).toEqual({ accent: "#FF0000" });
    expect(isDraftDirty()).toBe(false);
  });
  it("discard restores the saved colours", () => {
    setDraftColor("deepDark", "uiBg", "#010101");
    discardDraft();
    expect(cssVar("--ui-bg")).toBe(DEFAULT_PALETTES.deepDark.uiBg);
    expect(editedPalette("deepDark").uiBg).toBe(DEFAULT_PALETTES.deepDark.uiBg);
  });
  it("reset to defaults is a draft for built-in themes", () => {
    setApp({ settings: normalizeSettings({ themeOverrides: { dark: { accent: "#123456" } } }) });
    resetDraftToDefaults("dark");
    expect(getApp().settings.themeOverrides.dark.accent).toBe("#123456");
    saveDraft();
    expect(getApp().settings.themeOverrides.dark).toEqual({});
  });
  it("save as new theme keeps the source unchanged and activates the copy", () => {
    setDraftColor("deepDark", "accent", "#00FF00");
    const id = saveAsNewTheme("deepDark", "Zielony");
    const s = getApp().settings;
    expect(s.customThemes).toHaveLength(1);
    expect(s.customThemes[0]).toMatchObject({ id, name: "Zielony", base: "deepDark" });
    expect(s.customThemes[0].palette.accent).toBe("#00FF00");
    expect(s.themeOverrides.deepDark).toEqual({});
    expect(s.theme).toBe(id);
    expect(cssVar("--accent")).toBe("#00FF00");
  });
  it("custom themes can be edited, renamed and deleted; built-ins cannot", async () => {
    const id = saveAsNewTheme("dark", "Mój");
    setDraftColor(id, "text", "#EEEEEE");
    saveDraft();
    expect(themePalette(getApp().settings, id).text).toBe("#EEEEEE");
    expect(validateThemeName("dark")).not.toBeNull();
    expect(validateThemeName("mój")).not.toBeNull();
    expect(validateThemeName("Mój", id)).toBeNull();
    expect(validateThemeName("  ")).not.toBeNull();
    renameTheme(id, "Nowa nazwa");
    expect(getApp().settings.customThemes[0].name).toBe("Nowa nazwa");
    renameTheme("dark", "X");
    deleteTheme("dark");
    expect(themeList(getApp().settings).filter((t) => t.builtin).map((t) => t.name)).toEqual(["Deep Dark", "Dark"]);
    // Source "dark" was not active, so the copy was not activated either.
    expect(getApp().settings.theme).toBe("deepDark");
    expect(await switchTheme(id)).toBe(true);
    expect(getApp().settings.theme).toBe(id);
    // Deleting the active custom theme falls back to its built-in base.
    deleteTheme(id);
    expect(getApp().settings.customThemes).toEqual([]);
    expect(getApp().settings.theme).toBe("dark");
  });
  it("switching theme with unsaved changes: Anuluj keeps, Odrzuć drops, Zapisz saves", async () => {
    setDraftColor("deepDark", "accent", "#ABCDEF");
    answerNextDialog("cancel");
    expect(await switchTheme("dark")).toBe(false);
    expect(getApp().settings.theme).toBe("deepDark");
    expect(isDraftDirty()).toBe(true);

    answerNextDialog("discard");
    expect(await switchTheme("dark")).toBe(true);
    expect(getApp().settings.theme).toBe("dark");
    expect(getApp().settings.themeOverrides.deepDark).toEqual({});

    setDraftColor("dark", "accent", "#111111");
    answerNextDialog("save");
    expect(await resolveUnsavedTheme("x")).toBe(true);
    expect(getApp().settings.themeOverrides.dark.accent).toBe("#111111");
  });
  it("no dialog when nothing changed", async () => {
    setDraftColor("deepDark", "accent", DEFAULT_PALETTES.deepDark.accent);
    expect(await resolveUnsavedTheme("x")).toBe(true);
    expect(getApp().dialogs).toHaveLength(0);
    expect(DEFAULT_SETTINGS.customThemes).toEqual([]);
  });
});
