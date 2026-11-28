// Markdown parsing (CommonMark + GFM) into mdast with source positions, plus
// code highlighting (lowlight) and outline extraction. Runs inside a Web Worker
// in the app and directly in unit tests.
import { unified } from "unified";
import remarkParse from "remark-parse";
import remarkGfm from "remark-gfm";
import remarkFrontmatter from "remark-frontmatter";
import { createLowlight, common } from "lowlight";
import type { Root, Nodes, Heading, Code, PhrasingContent } from "mdast";
import type { Root as HastRoot } from "hast";

const processor = unified().use(remarkParse).use(remarkFrontmatter, ["yaml"]).use(remarkGfm);
const lowlight = createLowlight(common);

const LANG_ALIASES: Record<string, string> = {
  js: "javascript", jsx: "javascript", ts: "typescript", tsx: "typescript", sh: "bash", shell: "bash",
  zsh: "bash", ps: "powershell", ps1: "powershell", yml: "yaml", md: "markdown", py: "python",
  rs: "rust", cs: "csharp", "c#": "csharp", "c++": "cpp", html: "xml", htm: "xml", svg: "xml",
  kt: "kotlin", rb: "ruby", golang: "go", jsonc: "json", toml: "ini", dockerfile: "dockerfile",
};

export interface OutlineItem {
  depth: number;
  text: string;
  /** Source offset (UTF-16 code units) of the heading start. */
  offset: number;
  /** 1-based source line. */
  line: number;
  /** Index among headings, used to find the rendered element. */
  index: number;
}

export interface ParseResult {
  tree: Root;
  outline: OutlineItem[];
}

/** Max code block size that gets syntax highlighting (bigger blocks stay plain). */
const HIGHLIGHT_LIMIT = 60_000;

function plainText(nodes: PhrasingContent[]): string {
  let s = "";
  for (const n of nodes) {
    if ("value" in n && typeof n.value === "string" && n.type !== "html") s += n.value;
    else if ("children" in n) s += plainText(n.children as PhrasingContent[]);
  }
  return s;
}

export function highlightCode(node: Code): HastRoot | null {
  if (!node.lang || node.value.length > HIGHLIGHT_LIMIT) return null;
  const raw = node.lang.toLowerCase();
  const lang = LANG_ALIASES[raw] ?? raw;
  if (!lowlight.registered(lang)) return null;
  try {
    return lowlight.highlight(lang, node.value);
  } catch {
    return null;
  }
}

export function parseMarkdown(src: string, highlight = true): ParseResult {
  const tree = processor.parse(src) as Root;
  const outline: OutlineItem[] = [];
  const walk = (node: Nodes) => {
    if (node.type === "heading") {
      const h = node as Heading;
      outline.push({
        depth: h.depth,
        text: plainText(h.children).trim() || "(bez tytułu)",
        offset: h.position?.start.offset ?? 0,
        line: h.position?.start.line ?? 1,
        index: outline.length,
      });
      return;
    }
    if (node.type === "code") {
      if (highlight) {
        const hl = highlightCode(node);
        if (hl) (node.data ??= {} as any).hl = hl;
      }
      return;
    }
    if ("children" in node) for (const c of node.children) walk(c as Nodes);
  };
  walk(tree);
  return { tree, outline };
}
