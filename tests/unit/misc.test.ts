import { describe, it, expect } from "vitest";
import { normalizeSettings, DEFAULT_SETTINGS, sanitizeFontName, applySettingsToDom } from "../../src/settings/settings";
import { effectivePalette, DEFAULT_PALETTES, cssVarName } from "../../src/settings/themes";
import { classifyUrl, resolveImage, joinPath, resolveLocalPath } from "../../src/markdown/urls";
import { lineToY, yToLine } from "../../src/sync/scrollSync";
import { parseRecovery } from "../../src/docs/recovery";
import { parseSession } from "../../src/app/persist";
import { parseMarkdown } from "../../src/markdown/parse";
import { PreviewDoc } from "../../src/markdown/render";

describe("settings", () => {
  it("falls back to defaults for garbage", () => {
    expect(normalizeSettings(null)).toEqual(DEFAULT_SETTINGS);
    expect(normalizeSettings("x")).toEqual(DEFAULT_SETTINGS);
  });
  it("clamps numbers, validates colours and fonts", () => {
    const s = normalizeSettings({
      theme: "dark",
      fonts: { editorSize: 500, previewLineHeight: -3, ui: 'Evil"; } body{', editor: "Consolas" },
      themeOverrides: { dark: { accent: "#ABCDEF", uiBg: "red", nope: "#000" } },
    });
    expect(s.theme).toBe("dark");
    expect(s.fonts.editorSize).toBe(32);
    expect(s.fonts.previewLineHeight).toBe(1);
    expect(s.fonts.ui).toBe("Evil  body");
    expect(s.fonts.editor).toBe("Consolas");
    expect(s.themeOverrides.dark).toEqual({ accent: "#ABCDEF" });
  });
  it("never hides both editor and preview", () => {
    expect(normalizeSettings({ layout: { editor: false, preview: false } }).layout.editor).toBe(true);
  });
  it("defaults: Deep Dark, scroll+selection sync and session restore on", () => {
    expect(DEFAULT_SETTINGS.theme).toBe("deepDark");
    expect(DEFAULT_SETTINGS.sync).toEqual({ scroll: true, selection: true });
    expect(DEFAULT_SETTINGS.restoreSession).toBe(true);
  });
  it("palettes from the specification", () => {
    expect(DEFAULT_PALETTES.deepDark).toMatchObject({ uiBg: "#151516", sidebarBg: "#1A1A1C", editorBg: "#19191B", previewBg: "#101011", border: "#2B2B2E", text: "#D1D1D5", tabActive: "#252527", hover: "#2C2C30", textMuted: "#929299", accent: "#8278B5", toolActive: "#302A43", selection: "#30465F" });
    expect(DEFAULT_PALETTES.dark).toMatchObject({ uiBg: "#1C1C1C", sidebarBg: "#212121", editorBg: "#181818", previewBg: "#0F131B", border: "#303030", text: "#D4D4D4" });
    expect(effectivePalette("dark", { accent: "#112233" }).accent).toBe("#112233");
    expect(effectivePalette("deepDark", { accent: "#112233" } as any).accent).toBe("#112233");
    expect(effectivePalette("deepDark", {}).accent).toBe("#8278B5");
  });
  it("applies tokens as CSS variables", () => {
    const el = document.createElement("div");
    applySettingsToDom(normalizeSettings({ theme: "dark", themeOverrides: { dark: { previewBg: "#010203" } } }), el);
    expect(el.style.getPropertyValue(cssVarName("previewBg"))).toBe("#010203");
    expect(el.style.getPropertyValue("--font-editor")).toContain("JetBrains Mono");
  });
  it("font names are sanitized", () => {
    expect(sanitizeFontName("", "Inter")).toBe("Inter");
    expect(sanitizeFontName("Segoe UI", "Inter")).toBe("Segoe UI");
  });
});

describe("url policy", () => {
  it("classifies links", () => {
    expect(classifyUrl("https://a.pl")).toBe("external");
    expect(classifyUrl("mailto:x@y.pl")).toBe("mailto");
    expect(classifyUrl("#sekcja")).toBe("anchor");
    expect(classifyUrl("docs/a.md")).toBe("local");
    expect(classifyUrl("C:\\docs\\a.md")).toBe("local");
    for (const u of ["javascript:alert(1)", "JaVaScRiPt:alert(1)", "java\nscript:alert(1)", " javascript:x", "vbscript:x", "data:text/html,x", "file:///C:/x"]) expect(classifyUrl(u), u).toBe("blocked");
  });
  it("resolves images", () => {
    expect(resolveImage("https://x.pl/a.png", { docDir: "C:\\d" }).kind).toBe("remote");
    expect(resolveImage("https://x.pl/a.png", { docDir: "C:\\d", allowedRemote: new Set(["https://x.pl/a.png"]) })).toEqual({ kind: "ok", src: "https://x.pl/a.png" });
    expect(resolveImage("img/a b.png", { docDir: null }).kind).toBe("unsaved");
    expect(resolveImage("javascript:x", { docDir: "C:\\d" }).kind).toBe("blocked");
    const r = resolveImage("../img/a%20b.png", { docDir: "C:\\docs\\sub" });
    expect(r).toEqual({ kind: "ok", src: "http://mdasset.localhost/" + encodeURIComponent("C:\\docs\\img\\a b.png") });
    expect(resolveImage("data:image/png;base64,AAAA", { docDir: null }).kind).toBe("ok");
    expect(resolveImage("data:text/html,x", { docDir: null }).kind).toBe("blocked");
  });
  it("joins paths", () => {
    expect(joinPath("C:\\a\\b", "../c/./d.md")).toBe("C:\\a\\c\\d.md");
    expect(resolveLocalPath("x.md#frag", "C:\\a")).toBe("C:\\a\\x.md");
  });
});

describe("scroll map", () => {
  it("interpolates both directions", () => {
    const m = { lines: Float64Array.from([1, 10, 20]), ys: Float64Array.from([0, 300, 400]) };
    expect(lineToY(m, 5.5)).toBe(150);
    expect(lineToY(m, 15)).toBe(350);
    expect(yToLine(m, 350)).toBe(15);
    expect(lineToY(m, 100)).toBe(400);
  });
  it("renderer records block anchors with source lines", () => {
    const d = new PreviewDoc(document.createElement("div"));
    const src = "# A\n\npara\n\n- x\n- y\n\n| a |\n|---|\n| b |";
    d.render(parseMarkdown(src).tree, src, { docDir: null });
    const lines = d.blocks.flatMap((b) => b.anchors.map((a) => [a.el.tagName, b.baseLine + a.line]));
    expect(lines).toEqual([["H1", 1], ["P", 3], ["LI", 5], ["LI", 6], ["TR", 8], ["TR", 10], ["DIV", 8]]);
  });
});

describe("persistence parsing", () => {
  it("rejects corrupted recovery entries", () => {
    expect(parseRecovery("{")).toBeNull();
    expect(parseRecovery(JSON.stringify({ v: 2 }))).toBeNull();
    const e = parseRecovery(JSON.stringify({ v: 1, id: "d1", name: "x", content: "c", path: null, encoding: "bogus" }));
    expect(e?.encoding).toBe("utf8");
  });
  it("sanitizes session data", () => {
    const s = parseSession({ docs: [{ path: "C:\\a.md", anchor: -5 }, { nope: 1 }, "x"], workspace: 5 });
    expect(s.docs).toEqual([{ path: "C:\\a.md", anchor: 0, head: 0, scrollTop: 0 }]);
    expect(s.workspace).toBeNull();
  });
});

describe("rendering safety and features", () => {
  const render = (src: string) => {
    const d = new PreviewDoc(document.createElement("div"));
    d.render(parseMarkdown(src).tree, src, { docDir: "C:\\d" });
    return d.root;
  };
  it("raw HTML is inert text, comments hidden", () => {
    const r = render('<script>alert(1)</script>\n\nA <b onclick="x()">b</b>\n\n<!-- ukryty -->');
    expect(r.querySelector("script, b")).toBeNull();
    expect(r.textContent).toContain("<script>alert(1)</script>");
    expect(r.textContent).not.toContain("ukryty");
  });
  it("outline ignores code blocks and recognises Setext", () => {
    const o = parseMarkdown("Tytuł\n=====\n\n```\n# nie\n```\n\n## Dwa\n## Dwa").outline;
    expect(o.map((x) => [x.depth, x.text])).toEqual([[1, "Tytuł"], [2, "Dwa"], [2, "Dwa"]]);
  });
  it("duplicate heading ids are unique", () => {
    const r = render("## Dwa\n\n## Dwa");
    expect([...r.querySelectorAll("h2")].map((h) => h.id)).toEqual(["dwa", "dwa-1"]);
  });
  it("checkbox variants and nested lists", () => {
    const r = render("1. [ ] a\n2. [X] b\n\n* [ ] c\n  + [x] d");
    expect([...r.querySelectorAll("input")].map((i) => (i as HTMLInputElement).checked)).toEqual([false, true, false, true]);
  });
  it("front matter rendered as a code-like block, not a heading", () => {
    const r = render("---\ntitle: x\n---\n\nTekst");
    expect(r.querySelector("pre.frontmatter")?.textContent).toBe("title: x");
    expect(r.querySelector("h2, hr")).toBeNull();
  });
});
