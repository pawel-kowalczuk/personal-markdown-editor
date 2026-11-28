import { describe, it, expect } from "vitest";
import { EditorState, EditorSelection, type TransactionSpec, type Transaction } from "@codemirror/state";
import { markdown, markdownLanguage } from "@codemirror/lang-markdown";
import { history, undo, redo } from "@codemirror/commands";
import {
  toggleInline,
  setHeading,
  toggleList,
  toggleQuote,
  insertCodeBlock,
  insertHorizontalRule,
  linkContext,
  insertLink,
  toggleTaskAt,
} from "../../src/editor/commands";
import { parseMarkdown } from "../../src/markdown/parse";

/** "|" marks the cursor, "[" and "]" a selection (anchor at "[" ). */
function mk(doc: string): EditorState {
  let anchor = doc.indexOf("[");
  let head = doc.indexOf("]");
  let text = doc;
  let sel: EditorSelection;
  if (anchor >= 0 && head >= 0 && doc.includes("⟦")) throw new Error();
  const c = doc.indexOf("|");
  if (c >= 0) {
    text = doc.slice(0, c) + doc.slice(c + 1);
    sel = EditorSelection.single(c);
  } else {
    anchor = doc.indexOf("⟨");
    text = doc.replace("⟨", "");
    head = text.indexOf("⟩");
    text = text.replace("⟩", "");
    sel = EditorSelection.single(anchor, head);
  }
  return EditorState.create({ doc: text, selection: sel, extensions: [markdown({ base: markdownLanguage }), history()] });
}

function run(state: EditorState, cmd: (t: { state: EditorState; dispatch: (tr: Transaction) => void }) => boolean): EditorState {
  let out = state;
  cmd({ state, dispatch: (tr) => (out = tr.state) });
  return out;
}

function show(s: EditorState): string {
  const r = s.selection.main;
  const d = s.doc.toString();
  if (r.empty) return d.slice(0, r.head) + "|" + d.slice(r.head);
  return d.slice(0, r.from) + "⟨" + d.slice(r.from, r.to) + "⟩" + d.slice(r.to);
}

function undoAll(s: EditorState): EditorState {
  let out = s;
  undo({ state: s, dispatch: (tr) => (out = tr.state) });
  return out;
}

describe("inline formatting", () => {
  it("wraps selection and keeps it selected", () => {
    expect(show(run(mk("To jest ⟨ważna informacja⟩."), toggleInline("**")))).toBe("To jest **⟨ważna informacja⟩**.");
  });
  it("toggles off when used again", () => {
    const once = run(mk("To jest ⟨ważna⟩."), toggleInline("**"));
    expect(show(run(once, toggleInline("**")))).toBe("To jest ⟨ważna⟩.");
  });
  it("removes formatting with cursor inside", () => {
    expect(show(run(mk("a **gr|uby** b"), toggleInline("**")))).toBe("a gr|uby b");
    expect(show(run(mk("a *kur|sywa* b"), toggleInline("*")))).toBe("a kur|sywa b");
    expect(show(run(mk("a ~~sk|reśl~~ b"), toggleInline("~~")))).toBe("a sk|reśl b");
    expect(show(run(mk("a `ko|d` b"), toggleInline("`")))).toBe("a ko|d b");
  });
  it("inserts empty pair with cursor inside, second click removes it", () => {
    const s = run(mk("tekst |"), toggleInline("**"));
    expect(show(s)).toBe("tekst **|**");
    expect(show(run(s, toggleInline("**")))).toBe("tekst |");
  });
  it("selection including markers strips them", () => {
    expect(show(run(mk("x ⟨~~abc~~⟩ y"), toggleInline("~~")))).toBe("x ⟨abc⟩ y");
  });
  it("markers hug text (trailing space not wrapped)", () => {
    expect(show(run(mk("⟨słowo ⟩dalej"), toggleInline("*")))).toBe("*⟨słowo*⟩ dalej".replace("*⟨słowo*⟩", "⟨*słowo*⟩").replace("⟨*słowo*⟩", "*⟨słowo⟩*"));
  });
  it("multi-line selection wraps each line", () => {
    expect(run(mk("⟨linia jeden\nlinia dwa⟩"), toggleInline("**")).doc.toString()).toBe("**linia jeden**\n**linia dwa**");
  });
  it("is a single undo step", () => {
    const s = run(mk("a ⟨b⟩ c"), toggleInline("**"));
    expect(undoAll(s).doc.toString()).toBe("a b c");
  });
});

describe("headings", () => {
  it("adds, replaces level and removes", () => {
    let s = run(mk("Tytuł|"), setHeading(2));
    expect(show(s)).toBe("## Tytuł|");
    s = run(s, setHeading(4));
    expect(show(s)).toBe("#### Tytuł|");
    s = run(s, setHeading(4));
    expect(show(s)).toBe("Tytuł|");
  });
  it("all six levels", () => {
    for (let n = 1; n <= 6; n++) expect(run(mk("x|"), setHeading(n)).doc.toString()).toBe(`${"#".repeat(n)} x`);
  });
  it("multiple lines", () => {
    expect(run(mk("⟨a\n\n## b⟩"), setHeading(3)).doc.toString()).toBe("### a\n\n### b");
  });
  it("cursor on empty line lands after marker", () => {
    expect(show(run(mk("|"), setHeading(1)))).toBe("# |");
  });
  it("list item converted to heading loses its marker", () => {
    expect(run(mk("- elem|ent"), setHeading(3)).doc.toString()).toBe("### element");
  });
  it("Setext heading converted to ATX", () => {
    expect(run(mk("Tyt|uł\n====="), setHeading(2)).doc.toString()).toBe("## Tytuł");
  });
});

describe("lists and quotes", () => {
  it("bullet list on several lines and toggle off", () => {
    let s = run(mk("⟨jeden\ndwa⟩"), toggleList("bullet"));
    expect(s.doc.toString()).toBe("- jeden\n- dwa");
    s = run(s, toggleList("bullet"));
    expect(s.doc.toString()).toBe("jeden\ndwa");
  });
  it("ordered list numbering and conversion from bullets", () => {
    expect(run(mk("⟨- a\n- b\n- c⟩"), toggleList("ordered")).doc.toString()).toBe("1. a\n2. b\n3. c");
  });
  it("task list conversion keeps nesting", () => {
    expect(run(mk("⟨- a\n  - b⟩"), toggleList("task")).doc.toString()).toBe("- [ ] a\n  - [ ] b");
  });
  it("empty line gets marker with cursor after it", () => {
    expect(show(run(mk("|"), toggleList("task")))).toBe("- [ ] |");
  });
  it("quote add/remove on multiple lines", () => {
    let s = run(mk("⟨a\n\nb⟩"), toggleQuote);
    expect(s.doc.toString()).toBe("> a\n>\n> b");
    s = run(s, toggleQuote);
    expect(s.doc.toString()).toBe("a\n\nb");
  });
});

describe("blocks", () => {
  it("code block with language, empty selection", () => {
    let out = mk("tekst\n|");
    insertCodeBlock("ts", out, (tr) => (out = tr.state));
    expect(show(out)).toBe("tekst\n\n```ts\n|\n```");
  });
  it("code block wraps selected lines and toggles off", () => {
    let out = mk("⟨let a = 1;\nlet b = 2;⟩");
    insertCodeBlock("", out, (tr) => (out = tr.state));
    expect(out.doc.toString()).toBe("```\nlet a = 1;\nlet b = 2;\n```");
    insertCodeBlock("", out, (tr) => (out = tr.state));
    expect(out.doc.toString()).toBe("let a = 1;\nlet b = 2;");
  });
  it("horizontal rule never becomes a Setext underline", () => {
    for (const d of ["Akapit|", "Akapit\n|", "Akapit|\nDalej", "|"]) {
      const s = run(mk(d), insertHorizontalRule);
      const tree = parseMarkdown(s.doc.toString()).tree;
      expect(tree.children.some((c) => c.type === "thematicBreak"), s.doc.toString()).toBe(true);
      expect(tree.children.some((c) => c.type === "heading"), s.doc.toString()).toBe(false);
    }
  });
});

describe("links", () => {
  it("uses selected text as label", () => {
    const s = mk("Zobacz ⟨dokumentację⟩ tutaj");
    const info = linkContext(s);
    expect(info.text).toBe("dokumentację");
    let out = s;
    insertLink(s, (tr) => (out = tr.state), info, info.text, "https://example.com/a b");
    expect(out.doc.toString()).toBe("Zobacz [dokumentację](<https://example.com/a b>) tutaj");
  });
  it("detects URL selection and existing link", () => {
    expect(linkContext(mk("⟨https://x.pl⟩")).url).toBe("https://x.pl");
    const info = linkContext(mk("a [etyk|ieta](https://y.pl) b"));
    expect(info).toMatchObject({ text: "etykieta", url: "https://y.pl" });
  });
});

describe("task toggling", () => {
  it("toggles only the marker at the given source offset, undoable", () => {
    const doc = "- [ ] zadanie\n- [ ] zadanie\n  - [x] zagnieżdżone";
    let s = EditorState.create({ doc, extensions: [history()] });
    const second = doc.indexOf("[ ]", 5) + 1;
    expect(toggleTaskAt(s, (tr) => (s = tr.state), second)).toBe(true);
    expect(s.doc.toString()).toBe("- [ ] zadanie\n- [x] zadanie\n  - [x] zagnieżdżone");
    const nested = doc.indexOf("[x]") + 1;
    toggleTaskAt(s, (tr) => (s = tr.state), nested);
    expect(s.doc.toString()).toBe("- [ ] zadanie\n- [x] zadanie\n  - [ ] zagnieżdżone");
    let u = s;
    undo({ state: s, dispatch: (tr) => (u = tr.state) });
    expect(u.doc.toString()).toBe("- [ ] zadanie\n- [x] zadanie\n  - [x] zagnieżdżone");
    let r = u;
    redo({ state: u, dispatch: (tr) => (r = tr.state) });
    expect(r.doc.toString()).toBe(s.doc.toString());
  });
  it("rejects stale positions", () => {
    let s = EditorState.create({ doc: "zwykły tekst [x]" });
    expect(toggleTaskAt(s, (tr) => (s = tr.state), 14)).toBe(false);
    expect(toggleTaskAt(s, (tr) => (s = tr.state), 3)).toBe(false);
  });
  it("supports ordered and + / * variants", () => {
    for (const doc of ["1. [ ] a", "+ [ ] a", "* [X] a", "> - [ ] a"]) {
      let s = EditorState.create({ doc });
      const off = doc.indexOf("[") + 1;
      expect(toggleTaskAt(s, (tr) => (s = tr.state), off), doc).toBe(true);
    }
  });
});

void ({} as TransactionSpec);
