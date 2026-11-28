// Generates THIRD_PARTY_LICENSES.md from installed npm production dependencies and the
// Rust dependency graph (cargo metadata). Run after `npm install`.
import { execSync } from "node:child_process";
import { readFileSync, writeFileSync, existsSync } from "node:fs";
import { join, dirname } from "node:path";
import { fileURLToPath } from "node:url";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");

// npm: walk the production dependency tree
const tree = JSON.parse(execSync("npm ls --omit=dev --all --json", { cwd: root, maxBuffer: 64 << 20 }).toString());
const npm = new Map();
(function walk(deps) {
  for (const [name, info] of Object.entries(deps ?? {})) {
    if (!info.version) continue;
    const key = `${name}@${info.version}`;
    if (!npm.has(key)) {
      let license = "?";
      const pj = join(root, "node_modules", name, "package.json");
      if (existsSync(pj)) {
        const p = JSON.parse(readFileSync(pj, "utf8"));
        license = typeof p.license === "string" ? p.license : p.license?.type ?? (p.licenses ? p.licenses.map((l) => l.type).join(" OR ") : "?");
      }
      npm.set(key, { name, version: info.version, license });
    }
    walk(info.dependencies);
  }
})(tree.dependencies);

// cargo
const meta = JSON.parse(
  execSync("cargo metadata --format-version 1 --filter-platform x86_64-pc-windows-msvc", {
    cwd: join(root, "src-tauri"),
    maxBuffer: 256 << 20,
    env: { ...process.env, PATH: `${process.env.USERPROFILE}\\.cargo\\bin;${process.env.PATH}` },
  }).toString(),
);
const resolveIds = new Set(meta.resolve.nodes.map((n) => n.id));
const crates = meta.packages
  .filter((p) => resolveIds.has(p.id) && p.name !== "markdown-editor")
  .map((p) => ({ name: p.name, version: p.version, license: p.license ?? (p.license_file ? "see license file" : "?") }))
  .sort((a, b) => a.name.localeCompare(b.name));

const rows = (list) => list.map((p) => `| ${p.name} | ${p.version} | ${p.license} |`).join("\n");
const npmList = [...npm.values()].sort((a, b) => a.name.localeCompare(b.name));

const md = `# Licencje komponentów zewnętrznych

Aplikacja wykorzystuje wyłącznie bezpłatne biblioteki open source. Pełne teksty licencji znajdują się w katalogach pakietów (\`node_modules/<pakiet>/LICENSE\`, rejestr crates.io).

## Fonty

| Font | Licencja | Źródło |
|---|---|---|
| Inter | SIL Open Font License 1.1 | pakiet @fontsource/inter (Rasmus Andersson) |
| JetBrains Mono | SIL Open Font License 1.1 | pakiet @fontsource/jetbrains-mono (JetBrains) |

Fonty są dołączone do aplikacji (bez pobierania z internetu), zgodnie z OFL 1.1 (dozwolone osadzanie i redystrybucja razem z oprogramowaniem).

## Ikony

Lucide (lucide-react) — licencja ISC. Ikona aplikacji jest autorska (generowana skryptem \`scripts/gen-icon.mjs\`).

## Pakiety npm (produkcyjne, ${npmList.length})

| Pakiet | Wersja | Licencja |
|---|---|---|
${rows(npmList)}

## Crates Rust (${crates.length}, Windows x64)

| Crate | Wersja | Licencja |
|---|---|---|
${rows(crates)}

## Środowisko uruchomieniowe

Microsoft Edge WebView2 Runtime — komponent systemowy Microsoft, instalowany przez bootstrapper Microsoft, jeśli go brakuje.
`;
writeFileSync(join(root, "THIRD_PARTY_LICENSES.md"), md);
console.log(`npm: ${npmList.length}, crates: ${crates.length}`);
