// Character-level selection mapping tests (editor ⇄ preview), run in jsdom on the real
// parser + renderer. Expected ranges are compared exactly, not just "something selected".
import { describe, it, expect } from "vitest";
import { parseMarkdown } from "../../src/markdown/parse";
import { PreviewDoc } from "../../src/markdown/render";
import { sourceToDom, domToSource, partsText } from "../../src/sync/selectionMap";

function render(src: string, doc?: PreviewDoc): PreviewDoc {
  const d = doc ?? new PreviewDoc(document.createElement("div"));
  if (!doc) document.body.appendChild(d.root);
  d.render(parseMarkdown(src).tree, src, { docDir: "C:\\docs" });
  return d;
}

/** Source range of the n-th occurrence of `needle` (0-based). */
function find(src: string, needle: string, nth = 0): [number, number] {
  let i = -1;
  for (let k = 0; k <= nth; k++) {
    i = src.indexOf(needle, i + 1);
    if (i < 0) throw new Error(`not found: ${needle}`);
  }
  return [i, i + needle.length];
}

function editorToPreview(src: string, needle: string, nth = 0, reverse = false): string {
  const d = render(src);
  const [a, b] = find(src, needle, nth);
  return partsText(reverse ? sourceToDom(d, b, a) : sourceToDom(d, a, b));
}

/** Selects the n-th occurrence of `text` in the rendered preview and maps it back. */
function previewToEditor(src: string, text: string, nth = 0): string | null {
  const d = render(src);
  const walker = document.createTreeWalker(d.root, NodeFilter.SHOW_TEXT);
  // Concatenate visible text to locate the occurrence across text nodes.
  const nodes: Text[] = [];
  let all = "";
  const startsAt: number[] = [];
  while (walker.nextNode()) {
    const t = walker.currentNode as Text;
    nodes.push(t);
    startsAt.push(all.length);
    all += t.data;
  }
  let idx = -1;
  for (let k = 0; k <= nth; k++) {
    idx = all.indexOf(text, idx + 1);
    if (idx < 0) throw new Error(`not in preview: ${text}`);
  }
  const locate = (pos: number, isEnd: boolean): [Text, number] => {
    for (let i = nodes.length - 1; i >= 0; i--) {
      if (startsAt[i] < pos || (startsAt[i] === pos && !isEnd)) return [nodes[i], pos - startsAt[i]];
    }
    return [nodes[0], 0];
  };
  const [sn, so] = locate(idx, false);
  const [en, eo] = locate(idx + text.length, true);
  const r = document.createRange();
  r.setStart(sn, so);
  r.setEnd(en, eo);
  const res = domToSource(d, r);
  return res ? src.slice(res.from, res.to) : null;
}

describe("editor → preview", () => {
  it("bold phrase from the specification example", () => {
    const src = "To jest **ważna informacja**.";
    expect(editorToPreview(src, "ważna informacja")).toBe("ważna informacja");
    expect(editorToPreview(src, "**ważna informacja**")).toBe("ważna informacja");
    expect(editorToPreview(src, "jest **ważna")).toBe("jest |ważna");
  });
  it("only markup selected → nothing highlighted", () => {
    const src = "To jest **ważna informacja**.";
    expect(editorToPreview(src, "**")).toBe("");
    expect(editorToPreview("# Tytuł", "# ")).toBe("");
    expect(editorToPreview("[etykieta](https://example.com)", "(https://example.com)")).toBe("");
  });
  it("single word, part of word, several words", () => {
    const src = "Pierwszy akapit z kilkoma słowami.";
    expect(editorToPreview(src, "akapit")).toBe("akapit");
    expect(editorToPreview(src, "kapi")).toBe("kapi");
    expect(editorToPreview(src, "z kilkoma słowami")).toBe("z kilkoma słowami");
  });
  it("reverse direction gives the same result", () => {
    expect(editorToPreview("a **bold** z", "bold", 0, true)).toBe("bold");
  });
  it("headings (ATX and Setext)", () => {
    expect(editorToPreview("## Nagłówek drugi", "Nagłówek")).toBe("Nagłówek");
    expect(editorToPreview("Setext\n======", "Setext")).toBe("Setext");
  });
  it("italic, strikethrough and nested formatting", () => {
    const src = "Tekst *kursywa* oraz ~~skreślone~~ i ***oba naraz*** koniec.";
    expect(editorToPreview(src, "kursywa")).toBe("kursywa");
    expect(editorToPreview(src, "~~skreślone~~")).toBe("skreślone");
    expect(editorToPreview(src, "oba naraz")).toBe("oba naraz");
    expect(editorToPreview(src, "*kursywa* oraz ~~skreślone~~")).toBe("kursywa| oraz |skreślone");
  });
  it("link label vs URL", () => {
    const src = "Zobacz [etykieta linku](https://example.com/a) tutaj.";
    expect(editorToPreview(src, "etykieta")).toBe("etykieta");
    expect(editorToPreview(src, "example")).toBe("");
  });
  it("lists and checklists", () => {
    const src = "- jeden\n- dwa\n  - zagnieżdżony\n- [ ] zadanie\n- [x] zrobione";
    expect(editorToPreview(src, "zagnieżdżony")).toBe("zagnieżdżony");
    expect(editorToPreview(src, "zadanie")).toBe("zadanie");
    expect(editorToPreview(src, "[x] zrobione")).toBe("zrobione");
  });
  it("blockquote spanning lines", () => {
    const src = "> pierwsza linia\n> druga linia";
    expect(editorToPreview(src, "linia\n> druga")).toBe("linia\ndruga");
  });
  it("table cell fragment", () => {
    const src = "| Kolumna A | Kolumna B |\n|---|---|\n| wartość 1 | wartość 2 |";
    expect(editorToPreview(src, "wartość 2")).toBe("wartość 2");
    expect(editorToPreview(src, "tość 1 | war")).toBe("tość 1|war");
  });
  it("code block fragment with syntax highlighting", () => {
    const src = "```js\nconst answer = 42; // komentarz\n```";
    expect(editorToPreview(src, "answer = 42")).toBe("answer = |42");
    expect(editorToPreview(src, "komentarz")).toBe("komentarz");
    expect(editorToPreview(src, "```js")).toBe("");
  });
  it("inline code", () => {
    expect(editorToPreview("Użyj `npm run dev` teraz", "run")).toBe("run");
    expect(editorToPreview("Użyj `npm run dev` teraz", "`")).toBe("");
  });
  it("Polish characters, emoji and combined characters", () => {
    const src = "Zażółć 😀 gęślą jaźń 👨‍👩‍👧 rodzina é";
    expect(editorToPreview(src, "😀 gęś")).toBe("😀 gęś");
    expect(editorToPreview(src, "👨‍👩‍👧")).toBe("👨‍👩‍👧");
    expect(editorToPreview(src, "jaźń")).toBe("jaźń");
  });
  it("entities and escaped characters", () => {
    const src = "A &amp; B \\*nie kursywa\\* &copy; 2026";
    expect(editorToPreview(src, "&amp;")).toBe("&");
    expect(editorToPreview(src, "\\*nie")).toBe("*nie");
    expect(editorToPreview(src, "&copy;")).toBe("©");
    expect(editorToPreview(src, "\\")).toBe("");
  });
  it("multi-paragraph selection", () => {
    const src = "Akapit pierwszy.\n\nAkapit drugi.";
    expect(editorToPreview(src, "pierwszy.\n\nAkapit")).toBe("pierwszy.|Akapit");
  });
  it("text inside safe HTML elements is mapped; tags alone select nothing", () => {
    const src = '# <span style="color:orange">2026.11.23</span>\n\nTo <span style="color:red">czerwony &amp; **gruby**</span> tekst<br>dalej';
    expect(editorToPreview(src, "2026.11")).toBe("2026.11");
    expect(editorToPreview(src, "czerwony &amp; **gruby**")).toBe("czerwony & |gruby");
    expect(editorToPreview(src, '<span style="color:red">')).toBe("");
    expect(editorToPreview(src, "<br>")).toBe("");
    expect(previewToEditor(src, "czerwony & gruby")).toBe("czerwony &amp; **gruby");
    expect(previewToEditor(src, "2026.11.23")).toBe("2026.11.23");
  });
  it("text inside block HTML is mapped", () => {
    const src = '<div align="center">\n  <b>Środek</b> &amp; reszta\n</div>';
    expect(editorToPreview(src, "Środek")).toBe("Środek");
    expect(previewToEditor(src, "reszta")).toBe("reszta");
  });
  it("repeated text maps to the right occurrence", () => {
    const src = "powtórka i powtórka\n\n**powtórka**";
    const d = render(src);
    const [a, b] = find(src, "powtórka", 1);
    const parts = sourceToDom(d, a, b);
    expect(parts).toHaveLength(1);
    expect(parts[0].start).toBe(11);
    const [a2, b2] = find(src, "powtórka", 2);
    const parts2 = sourceToDom(d, a2, b2);
    expect(parts2[0].node.parentElement?.tagName).toBe("STRONG");
  });
});

describe("preview → editor", () => {
  it("bold phrase from the specification example", () => {
    expect(previewToEditor("To jest **ważna informacja**.", "ważna informacja")).toBe("ważna informacja");
  });
  it("selection across several formatting elements is deterministic", () => {
    const src = "zwykły **gruby** *kursywa* `kod` koniec";
    expect(previewToEditor(src, "gruby kursywa kod")).toBe("gruby** *kursywa* `kod");
  });
  it("partial word and repeated text", () => {
    expect(previewToEditor("abc słowo abc słowo", "łow", 1)).toBe("łow");
    const src = "abc słowo abc słowo";
    const d = render(src);
    void d;
  });
  it("link label", () => {
    expect(previewToEditor("[Etykieta](https://x.y/z)", "Etykieta")).toBe("Etykieta");
  });
  it("entities and escapes map to their full source", () => {
    expect(previewToEditor("A &amp; B", "&")).toBe("&amp;");
    expect(previewToEditor("x \\* y", "*")).toBe("*");
  });
  it("table and code", () => {
    expect(previewToEditor("| a | b |\n|---|---|\n| komórka | inna |", "komórka")).toBe("komórka");
    expect(previewToEditor("```python\ndef funkcja(x):\n    return x\n```", "funkcja(x)")).toBe("funkcja(x)");
  });
  it("emoji and Polish text", () => {
    expect(previewToEditor("Łódź 😀 żółw", "😀 żółw")).toBe("😀 żółw");
  });
  it("multi-line in blockquote and list", () => {
    expect(previewToEditor("> raz\n> dwa", "raz\ndwa")).toBe("raz\n> dwa");
    expect(previewToEditor("- [ ] zadanie pierwsze\n- [x] zadanie drugie", "pierwsze")).toBe("pierwsze");
  });
  it("heading text", () => {
    expect(previewToEditor("### Trzeci poziom", "Trzeci")).toBe("Trzeci");
  });
});

describe("block reuse keeps mapping valid", () => {
  it("offsets shift correctly after edits before a reused block", () => {
    const d = new PreviewDoc(document.createElement("div"));
    document.body.appendChild(d.root);
    let src = "Pierwszy.\n\nDrugi **akapit**.";
    d.render(parseMarkdown(src).tree, src, { docDir: null });
    const strongBefore = d.root.querySelector("strong");
    src = "Pierwszy zmieniony tekst.\n\nDrugi **akapit**.";
    d.render(parseMarkdown(src).tree, src, { docDir: null });
    // Same DOM element reused
    expect(d.root.querySelector("strong")).toBe(strongBefore);
    const [a, b] = find(src, "akapit");
    expect(partsText(sourceToDom(d, a, b))).toBe("akapit");
    expect(d.root.children.length).toBe(2);
  });
  it("removing and reordering blocks", () => {
    const d = new PreviewDoc(document.createElement("div"));
    let src = "A\n\nB\n\nC";
    d.render(parseMarkdown(src).tree, src, { docDir: null });
    src = "C\n\nA";
    d.render(parseMarkdown(src).tree, src, { docDir: null });
    expect(d.root.textContent).toBe("CA");
    const [a, b] = find(src, "A");
    expect(partsText(sourceToDom(d, a, b))).toBe("A");
  });
});
