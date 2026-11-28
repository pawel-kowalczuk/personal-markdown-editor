// Platform differences: macOS shortcut notation and POSIX paths (run on any OS).
import { describe, expect, it } from "vitest";
import { displayKeys, displayKeysInText } from "../../src/app/platform";
import { eventCombo } from "../../src/app/commands";
import { dirname, joinPath, pathKey, pathSep, resolveLocalPath, resolveImage, basename } from "../../src/markdown/urls";

const key = (init: Partial<KeyboardEvent> & { key: string; code: string }) =>
  ({ ctrlKey: false, metaKey: false, altKey: false, shiftKey: false, isComposing: false, ...init }) as KeyboardEvent;

describe("macOS shortcuts", () => {
  it("shows shortcuts with macOS symbols in Apple order", () => {
    expect(displayKeys("Ctrl+S", true)).toBe("⌘S");
    expect(displayKeys("Ctrl+Shift+S", true)).toBe("⇧⌘S");
    expect(displayKeys("Ctrl+Alt+S", true)).toBe("⌥⌘S");
    expect(displayKeys("Control+Shift+Tab", true)).toBe("⌃⇧⇥");
    expect(displayKeys("Ctrl+\\", true)).toBe("⌘\\");
    expect(displayKeys("F1", true)).toBe("F1");
    expect(displayKeys("Ctrl+Shift+S", false)).toBe("Ctrl+Shift+S");
    expect(displayKeysInText("cofnąć (Ctrl+Z).", true)).toBe("cofnąć (⌘Z).");
  });

  it("maps ⌘ to the primary modifier and keeps ⌃ distinct", () => {
    expect(eventCombo(key({ key: "s", code: "KeyS", metaKey: true }), true)).toBe("Ctrl+S");
    expect(eventCombo(key({ key: "a", code: "KeyA", ctrlKey: true }), true)).toBe("Control+A");
    expect(eventCombo(key({ key: "Tab", code: "Tab", ctrlKey: true }), true)).toBe("Control+Tab");
    // ⌥ changes e.key on macOS; the physical key is used.
    expect(eventCombo(key({ key: "ƒ", code: "KeyF", metaKey: true, altKey: true }), true)).toBe("Ctrl+Alt+F");
    expect(eventCombo(key({ key: "1", code: "Digit1", metaKey: true, altKey: true }), true)).toBe("Ctrl+Alt+1");
  });

  it("keeps the Windows mapping unchanged", () => {
    expect(eventCombo(key({ key: "s", code: "KeyS", ctrlKey: true }), false)).toBe("Ctrl+S");
    expect(eventCombo(key({ key: "Tab", code: "Tab", ctrlKey: true, shiftKey: true }), false)).toBe("Ctrl+Shift+Tab");
  });
});

describe("POSIX paths (macOS)", () => {
  it("joins, splits and compares POSIX paths", () => {
    expect(joinPath("/Users/pk/Docs", "../img/./a b.png")).toBe("/Users/pk/img/a b.png");
    expect(joinPath("/Users/pk/Docs", "/Volumes/Dysk/x.md")).toBe("/Volumes/Dysk/x.md");
    expect(dirname("/Users/pk/a.md")).toBe("/Users/pk");
    expect(dirname("/Users")).toBe("/");
    expect(basename("/Users/pk/Notatka ł.md")).toBe("Notatka ł.md");
    expect(pathSep("/Users/pk")).toBe("/");
    expect(pathKey("/Users/pk/Docs/")).toBe("/Users/pk/Docs");
    expect(pathKey("/Users/PK/a.md")).not.toBe(pathKey("/Users/pk/a.md"));
    expect(pathKey("/")).toBe("/");
  });

  it("resolves local links and images relative to a POSIX document folder", () => {
    expect(resolveLocalPath("inne/b.md#x", "/Users/pk/Docs")).toBe("/Users/pk/Docs/inne/b.md");
    expect(resolveLocalPath("/Users/pk/c.md", "/Users/pk/Docs")).toBe("/Users/pk/c.md");
    const r = resolveImage("obraz%20%C4%85.png", { docDir: "/Users/pk/Docs" });
    expect(r.kind).toBe("ok");
    expect(decodeURIComponent((r as { src: string }).src.split("/").pop()!)).toBe("/Users/pk/Docs/obraz ą.png");
  });

  it("keeps Windows paths unchanged", () => {
    expect(joinPath("C:\\a\\b", "../c/./d.md")).toBe("C:\\a\\c\\d.md");
    expect(pathKey("C:/A/B\\")).toBe("c:\\a\\b");
    expect(pathSep("C:\\a")).toBe("\\");
    expect(resolveLocalPath("/docs/x.md", "C:\\a")).toBe(joinPath("C:\\a", "/docs/x.md"));
  });
});
