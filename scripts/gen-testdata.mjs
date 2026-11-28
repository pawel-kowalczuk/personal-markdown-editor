// Generates representative performance test data in test-data/generated/ (never user files).
import { mkdirSync, writeFileSync, rmSync } from "node:fs";
import { join, dirname } from "node:path";
import { fileURLToPath } from "node:url";

const root = join(dirname(fileURLToPath(import.meta.url)), "..", "test-data", "generated");
rmSync(root, { recursive: true, force: true });
mkdirSync(root, { recursive: true });

let seed = 42;
const rnd = () => ((seed = (seed * 1103515245 + 12345) & 0x7fffffff) / 0x7fffffff);
const words = "lorem ipsum dolor sit amet zażółć gęślą jaźń dokumentacja specyfikacja agent model plik edytor podgląd synchronizacja zaznaczenie przewijanie tabela kod lista nagłówek".split(" ");
const sentence = (n) => Array.from({ length: n }, () => words[Math.floor(rnd() * words.length)]).join(" ");

function section(i) {
  const parts = [];
  parts.push(`## Sekcja ${i}: ${sentence(3)}`);
  parts.push(`${sentence(25)} **${sentence(3)}** i *${sentence(2)}* oraz \`kod_${i}\` z [linkiem](https://example.com/${i}). ${sentence(20)}`);
  parts.push(`- ${sentence(6)}\n- ${sentence(5)}\n  - ${sentence(4)}\n- [ ] zadanie ${i}\n- [x] zrobione ${i}`);
  if (i % 3 === 0) parts.push(`| Kolumna | Wartość | Opis |\n|---|---:|---|\n| a${i} | ${i * 3} | ${sentence(4)} |\n| b${i} | ${i * 7} | ${sentence(3)} |`);
  if (i % 4 === 0) parts.push("```typescript\nexport function f" + i + "(x: number): number {\n  // " + sentence(4) + "\n  return x * " + i + ";\n}\n```");
  if (i % 5 === 0) parts.push(`> ${sentence(15)}\n> ${sentence(10)}`);
  parts.push(`### Podsekcja ${i}.1\n\n${sentence(40)}`);
  return parts.join("\n\n");
}

function doc(targetBytes, title) {
  const out = [`# ${title}`, sentence(30)];
  let i = 1;
  let size = 0;
  while (size < targetBytes) {
    const s = section(i++);
    out.push(s);
    size += Buffer.byteLength(s) + 2;
  }
  return out.join("\n\n") + "\n";
}

writeFileSync(join(root, "typical-30kb.md"), doc(30_000, "Typowy dokument"));
writeFileSync(join(root, "long-250kb.md"), doc(250_000, "Długi dokument"));
writeFileSync(join(root, "large-1mb.md"), doc(1_000_000, "Duży dokument"));

const session = join(root, "session20");
mkdirSync(session);
for (let k = 1; k <= 20; k++) writeFileSync(join(session, `dokument-${String(k).padStart(2, "0")}.md`), doc(15_000 + k * 1000, `Dokument ${k}`));

const tree = join(root, "tree1000");
let count = 0;
for (let a = 0; a < 10; a++) {
  for (let b = 0; b < 10; b++) {
    const dir = join(tree, `folder-${a}`, `podfolder-${b}`);
    mkdirSync(dir, { recursive: true });
    for (let c = 0; c < 10; c++) {
      writeFileSync(join(dir, `notatka-${a}${b}${c}.md`), `# Notatka ${a}${b}${c}\n\n${sentence(20)}\n`);
      count++;
    }
  }
}
console.log(`generated in ${root}: 3 documents, 20-doc session, tree with ${count} files`);
