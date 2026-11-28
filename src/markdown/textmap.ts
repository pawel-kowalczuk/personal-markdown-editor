// Character-level alignment between a rendered string (an mdast node value) and the
// markdown source it came from.
//
// All offsets are UTF-16 code units — the unit used by JavaScript strings, by micromark
// positions, by CodeMirror and by DOM Text offsets — so no conversion is needed between
// parser, editor and DOM. A surrogate pair (emoji) simply maps unit-by-unit.
//
// For every unit i of the value we compute [starts[i], ends[i]): the source span that
// produced it. Escapes (`\*`) map to the escaped character only, character references
// (`&amp;`) map to the whole reference, and source characters that do not appear in the
// value (block quote markers, indentation, trailing spaces before soft breaks) are skipped.
// Units that cannot be matched get a zero-width span so they never select anything on
// their own.

import { decodeNamedCharacterReference } from "decode-named-character-reference";

export interface SpanMap {
  starts: Int32Array;
  ends: Int32Array;
}

const ASCII_PUNCT = /[!-/:-@[-`{-~]/;
const SKIPPABLE = new Set([" ", "\t", ">", "\n"]);

function decodeEntityAt(src: string, p: number, end: number): [string, number] | null {
  if (src.charCodeAt(p) !== 38 /* & */) return null;
  const semi = src.indexOf(";", p + 1);
  if (semi < 0 || semi >= end || semi - p > 40) return null;
  const body = src.slice(p + 1, semi);
  let decoded: string | false = false;
  if (body[0] === "#") {
    const hex = body[1] === "x" || body[1] === "X";
    const digits = hex ? body.slice(2) : body.slice(1);
    if (!(hex ? /^[0-9a-fA-F]{1,6}$/ : /^[0-9]{1,7}$/).test(digits)) return null;
    let cp = parseInt(digits, hex ? 16 : 10);
    if (cp === 0 || cp > 0x10ffff || (cp >= 0xd800 && cp <= 0xdfff)) cp = 0xfffd;
    decoded = String.fromCodePoint(cp);
  } else if (/^[A-Za-z][A-Za-z0-9]*$/.test(body)) {
    decoded = decodeNamedCharacterReference(body);
  }
  if (decoded === false) return null;
  return [decoded, semi + 1 - p];
}

/**
 * Aligns `value` with `src[start, end)`.
 * @param raw when true (code), escapes and entities are not interpreted.
 */
export function alignValue(value: string, src: string, start: number, end: number, raw = false): SpanMap {
  const n = value.length;
  const starts = new Int32Array(n);
  const ends = new Int32Array(n);
  let p = start;
  let i = 0;
  while (i < n) {
    const c = value[i];
    let matched = false;
    while (p < end) {
      const s = src[p];
      if (!raw && s === "\\" && p + 1 < end && ASCII_PUNCT.test(src[p + 1]) && src[p + 1] === c) {
        starts[i] = p + 1;
        ends[i] = p + 2;
        p += 2;
        i += 1;
        matched = true;
        break;
      }
      if (!raw && s === "&" && c !== "&") {
        const ent = decodeEntityAt(src, p, end);
        if (ent && value.startsWith(ent[0], i)) {
          for (let k = 0; k < ent[0].length; k++) {
            starts[i + k] = p;
            ends[i + k] = p + ent[1];
          }
          i += ent[0].length;
          p += ent[1];
          matched = true;
          break;
        }
      }
      if (!raw && s === "&" && c === "&") {
        // "&amp;" decoding to "&" vs. a literal "&": prefer the entity when it fits.
        const ent = decodeEntityAt(src, p, end);
        if (ent && ent[0] === "&" && ent[1] > 1) {
          starts[i] = p;
          ends[i] = p + ent[1];
          p += ent[1];
          i += 1;
          matched = true;
          break;
        }
      }
      if (s === c) {
        starts[i] = p;
        ends[i] = p + 1;
        p += 1;
        i += 1;
        matched = true;
        break;
      }
      if (SKIPPABLE.has(s) || (raw && s === "\r")) {
        p += 1;
        continue;
      }
      break;
    }
    if (!matched) {
      // Unmatched unit: zero-width at the current position.
      starts[i] = p;
      ends[i] = p;
      i += 1;
    }
  }
  return { starts, ends };
}

/** Alignment for inline code: content between the backtick runs, line endings become spaces. */
export function alignInlineCode(value: string, src: string, start: number, end: number): SpanMap {
  let open = 0;
  while (start + open < end && src[start + open] === "`") open++;
  let close = 0;
  while (end - close - 1 > start + open && src[end - close - 1] === "`") close++;
  let cs = start + open;
  let ce = end - close;
  const inner = src.slice(cs, ce).replace(/\n/g, " ");
  if (inner.length >= 2 && inner[0] === " " && inner[inner.length - 1] === " " && inner.trim() !== "") {
    cs += 1;
    ce -= 1;
  }
  const n = value.length;
  const starts = new Int32Array(n);
  const ends = new Int32Array(n);
  let p = cs;
  for (let i = 0; i < n; i++) {
    // Skip indentation after a line break inside the span (not part of the value).
    while (p < ce && src[p] !== value[i] && !(src[p] === "\n" && value[i] === " ")) p++;
    const q = Math.min(p, ce);
    starts[i] = q;
    ends[i] = Math.min(q + 1, ce);
    if (p < ce) p++;
  }
  return { starts, ends };
}

/** Start of the content of a fenced code block (first char after the opening fence line). */
export function codeContentStart(src: string, start: number, end: number): number {
  let p = start;
  while (p < end && (src[p] === " " || src[p] === "\t" || src[p] === ">")) p++;
  if (src[p] === "`" || src[p] === "~") {
    const nl = src.indexOf("\n", p);
    return nl < 0 || nl >= end ? end : nl + 1;
  }
  return start; // indented code
}
