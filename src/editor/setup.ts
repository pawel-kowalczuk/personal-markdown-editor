// CodeMirror configuration shared by all document states.
import { Compartment, EditorState, Prec, StateEffect, StateField, type Extension } from "@codemirror/state";
import {
  Decoration,
  type DecorationSet,
  EditorView,
  drawSelection,
  dropCursor,
  highlightActiveLine,
  highlightActiveLineGutter,
  highlightSpecialChars,
  keymap,
  lineNumbers,
  rectangularSelection,
} from "@codemirror/view";
import { defaultKeymap, history, historyKeymap, indentWithTab } from "@codemirror/commands";
import { searchKeymap, search, openSearchPanel } from "@codemirror/search";
import { HighlightStyle, syntaxHighlighting, indentOnInput, bracketMatching } from "@codemirror/language";
import { markdown, markdownLanguage, markdownKeymap } from "@codemirror/lang-markdown";
import { languages } from "@codemirror/language-data";
import { IS_MAC } from "../app/platform";
import { tags as t } from "@lezer/highlight";
import { toggleInline } from "./commands";

// ---------------------------------------------------------------------------------------
// Highlight of the range mapped from a preview selection (does not touch the selection).

export const setSyncHighlight = StateEffect.define<{ from: number; to: number } | null>();
const syncMark = Decoration.mark({ class: "cm-sync-highlight" });

export const syncHighlightField = StateField.define<DecorationSet>({
  create: () => Decoration.none,
  update(value, tr) {
    let v = tr.docChanged ? Decoration.none : value;
    for (const e of tr.effects) {
      if (e.is(setSyncHighlight)) {
        v = e.value && e.value.to > e.value.from ? Decoration.set([syncMark.range(e.value.from, Math.min(e.value.to, tr.state.doc.length))]) : Decoration.none;
      }
    }
    return v;
  },
  provide: (f) => EditorView.decorations.from(f),
});

// ---------------------------------------------------------------------------------------
// Theme: colours come from CSS variables so theme switching needs no reconfiguration.

const markdownHighlight = HighlightStyle.define([
  { tag: t.heading1, color: "var(--syn-heading)", fontWeight: "700" },
  { tag: t.heading2, color: "var(--syn-heading)", fontWeight: "700" },
  { tag: [t.heading3, t.heading4, t.heading5, t.heading6], color: "var(--syn-heading)", fontWeight: "600" },
  { tag: t.strong, color: "var(--syn-strong)", fontWeight: "700" },
  { tag: t.emphasis, color: "var(--syn-emphasis)", fontStyle: "italic" },
  { tag: t.strikethrough, color: "var(--syn-strike)", textDecoration: "line-through" },
  { tag: t.link, color: "var(--syn-link)" },
  { tag: t.url, color: "var(--syn-url)" },
  { tag: t.monospace, color: "var(--syn-code)" },
  { tag: t.quote, color: "var(--syn-quote)" },
  { tag: t.list, color: "var(--syn-list)" },
  { tag: [t.processingInstruction, t.contentSeparator, t.labelName], color: "var(--syn-marker)" },
  { tag: t.meta, color: "var(--syn-marker)" },
  { tag: [t.keyword, t.controlKeyword, t.moduleKeyword, t.operatorKeyword, t.definitionKeyword, t.modifier], color: "var(--syn-keyword)" },
  { tag: [t.string, t.special(t.string), t.regexp, t.character], color: "var(--syn-string)" },
  { tag: [t.number, t.bool, t.null, t.atom], color: "var(--syn-number)" },
  { tag: [t.comment, t.lineComment, t.blockComment, t.docComment], color: "var(--syn-comment)", fontStyle: "italic" },
  { tag: [t.function(t.variableName), t.function(t.propertyName)], color: "var(--syn-function)" },
  { tag: [t.typeName, t.className, t.namespace], color: "var(--syn-type)" },
  { tag: [t.variableName, t.propertyName], color: "var(--syn-variable)" },
  { tag: [t.tagName, t.angleBracket], color: "var(--syn-tag)" },
  { tag: [t.attributeName], color: "var(--syn-attr)" },
  { tag: t.invalid, color: "var(--danger)" },
]);

const baseTheme = EditorView.theme(
  {
    "&": { height: "100%", backgroundColor: "var(--editor-bg)", color: "var(--text)", fontSize: "var(--editor-size)" },
    ".cm-scroller": { fontFamily: "var(--font-editor)", lineHeight: "var(--editor-line-height)", overflow: "auto" },
    ".cm-content": { caretColor: "var(--text-strong)", padding: "10px 0 40vh 0" },
    ".cm-line": { padding: "0 18px 0 14px" },
    "&.cm-focused": { outline: "none" },
    ".cm-cursor, .cm-dropCursor": { borderLeftColor: "var(--text-strong)", borderLeftWidth: "2px" },
    "&.cm-focused > .cm-scroller > .cm-selectionLayer .cm-selectionBackground, .cm-selectionBackground, .cm-content ::selection": {
      backgroundColor: "var(--selection) !important",
    },
    // Translucent so the selection layer underneath stays visible.
    ".cm-activeLine": { backgroundColor: "color-mix(in srgb, var(--active-line) 55%, transparent)" },
    ".cm-gutters": { backgroundColor: "var(--editor-bg)", color: "var(--text-muted)", border: "none", opacity: "0.75" },
    ".cm-activeLineGutter": { backgroundColor: "var(--active-line)", color: "var(--text)" },
    ".cm-lineNumbers .cm-gutterElement": { padding: "0 6px 0 12px", minWidth: "36px", fontSize: "0.86em" },
    ".cm-sync-highlight": { backgroundColor: "var(--sync-highlight)", borderRadius: "2px" },
    ".cm-searchMatch": { backgroundColor: "color-mix(in srgb, var(--warning) 28%, transparent)", outline: "1px solid color-mix(in srgb, var(--warning) 55%, transparent)" },
    ".cm-searchMatch-selected": { backgroundColor: "color-mix(in srgb, var(--accent) 45%, transparent)" },
    ".cm-matchingBracket": { backgroundColor: "var(--hover)", outline: "1px solid var(--border)" },
    ".cm-panels": { backgroundColor: "var(--sidebar-bg)", color: "var(--text)", fontFamily: "var(--font-ui)", fontSize: "var(--ui-size)" },
    ".cm-panels-top": { borderBottom: "1px solid var(--border)" },
    ".cm-panel.cm-search": { padding: "6px 30px 6px 10px" },
    ".cm-panel.cm-search input, .cm-panel.cm-search button, .cm-panel.cm-search label": { fontSize: "var(--ui-size)", fontFamily: "var(--font-ui)" },
    ".cm-textfield": {
      backgroundColor: "var(--input-bg)",
      color: "var(--text)",
      border: "1px solid var(--border)",
      borderRadius: "4px",
      padding: "3px 6px",
      outline: "none",
    },
    ".cm-textfield:focus": { borderColor: "var(--accent)" },
    ".cm-button": {
      backgroundImage: "none",
      backgroundColor: "var(--input-bg)",
      color: "var(--text)",
      border: "1px solid var(--border)",
      borderRadius: "4px",
      padding: "3px 9px",
    },
    ".cm-button:hover": { backgroundColor: "var(--hover)" },
    ".cm-button:active": { backgroundColor: "var(--tool-active)" },
    ".cm-panel.cm-search [name=close]": { color: "var(--text-muted)", fontSize: "18px", top: "4px", right: "8px" },
    ".cm-panel.cm-search label": { color: "var(--text-muted)" },
    ".cm-tooltip": { backgroundColor: "var(--menu-bg)", border: "1px solid var(--border)", color: "var(--text)" },
  },
  { dark: true },
);

const polishPhrases = EditorState.phrases.of({
  Find: "Szukaj",
  Replace: "Zamień na",
  next: "następny",
  previous: "poprzedni",
  all: "wszystkie",
  "match case": "wielkość liter",
  regexp: "wyr. regularne",
  "by word": "całe słowa",
  replace: "zamień",
  "replace all": "zamień wszystkie",
  close: "zamknij",
  "current match": "bieżące dopasowanie",
  "on line": "w wierszu",
  "replaced match on line $": "zamieniono dopasowanie w wierszu $",
  "replaced $ matches": "zamieniono dopasowania: $",
  "Go to line": "Przejdź do wiersza",
  go: "przejdź",
  "Control character": "Znak sterujący",
});

// ---------------------------------------------------------------------------------------

export const wrapCompartment = new Compartment();
export const lineNumbersCompartment = new Compartment();

export interface EditorHooks {
  onLink: () => void;
  onCodeBlock: () => void;
}

/** Opens the search panel with the replace field focused (Ctrl+H). */
export function openReplace(view: EditorView): boolean {
  openSearchPanel(view);
  requestAnimationFrame(() => {
    const f = view.dom.querySelector<HTMLInputElement>(".cm-search input[name=replace]");
    f?.focus();
    f?.select();
  });
  return true;
}

export function wrapExt(on: boolean): Extension {
  return on ? EditorView.lineWrapping : [];
}
export function lineNumbersExt(on: boolean): Extension {
  return on ? [lineNumbers(), highlightActiveLineGutter()] : [];
}

export function buildExtensions(opts: { wrap: boolean; lineNumbers: boolean; hooks: EditorHooks; onUpdate: Extension }): Extension {
  const formattingKeymap = Prec.highest(
    keymap.of([
      { key: "Mod-b", run: (v) => toggleInline("**")(v) },
      { key: "Mod-i", run: (v) => toggleInline("*")(v) },
      { key: "Mod-k", run: () => (opts.hooks.onLink(), true) },
      { key: "Mod-Shift-x", run: (v) => toggleInline("~~")(v) },
      { key: "Mod-e", run: (v) => toggleInline("`")(v) },
      { key: "Mod-Shift-c", run: () => (opts.hooks.onCodeBlock(), true) },
      { key: IS_MAC ? "Mod-Alt-f" : "Mod-h", run: openReplace, preventDefault: true },
      { key: "Mod-f", run: (v) => openSearchPanel(v), preventDefault: true },
    ]),
  );
  return [
    polishPhrases,
    highlightSpecialChars(),
    history(),
    drawSelection(),
    dropCursor(),
    EditorState.allowMultipleSelections.of(true),
    indentOnInput(),
    bracketMatching(),
    rectangularSelection(),
    highlightActiveLine(),
    search({ top: true }),
    markdown({ base: markdownLanguage, codeLanguages: languages, addKeymap: false }),
    syntaxHighlighting(markdownHighlight),
    formattingKeymap,
    keymap.of([...markdownKeymap, ...defaultKeymap, ...historyKeymap, ...searchKeymap, indentWithTab]),
    baseTheme,
    syncHighlightField,
    wrapCompartment.of(wrapExt(opts.wrap)),
    lineNumbersCompartment.of(lineNumbersExt(opts.lineNumbers)),
    EditorView.contentAttributes.of({ spellcheck: "false", autocorrect: "off", autocapitalize: "off", "aria-label": "Edytor Markdown" }),
    opts.onUpdate,
  ];
}
