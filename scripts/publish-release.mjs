// Publishes a finished installer in GitHub Releases of the PUBLIC repository
// pawel-kowalczuk/personal-markdown-editor (installers are downloadable without signing in).
//
//   node scripts/publish-release.mjs <version> <windows|macos> <installer-file> [--commit <sha>]
//
// - Creates release "v<version>" (tag on --commit, default: HEAD) with the CHANGELOG
//   section of that version and a SHA-256 table, or – when the release already exists –
//   adds the installer of the other platform and its checksum to it.
// - Never overwrites an existing asset or release; never builds anything.
// - Refuses to run if the repository is not the expected one or its visibility differs from
//   EXPECTED_VISIBILITY (a changed visibility must be a deliberate decision of the owner).
// Requires GitHub CLI (gh) signed in to the repository owner.
import { execFileSync } from "node:child_process";
import { createHash } from "node:crypto";
import { readFileSync, writeFileSync, copyFileSync, mkdirSync, existsSync, statSync } from "node:fs";
import { join, dirname, basename } from "node:path";
import { fileURLToPath } from "node:url";
import { tmpdir } from "node:os";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const [version, platform, installer, ...rest] = process.argv.slice(2);
const commitIdx = rest.indexOf("--commit");
const commit = commitIdx >= 0 ? rest[commitIdx + 1] : null;
if (!/^\d+\.\d+\.\d+$/.test(version ?? "") || !["windows", "macos"].includes(platform) || !installer || !existsSync(installer)) {
  console.error("Usage: node scripts/publish-release.mjs <version> <windows|macos> <installer-file> [--commit <sha>]");
  process.exit(2);
}

const GH = [process.env.GH_PATH, "C:\\Program Files\\GitHub CLI\\gh.exe", "gh"].find((p) => p && (p === "gh" || existsSync(p)));
const gh = (args, opts = {}) => execFileSync(GH, args, { cwd: root, encoding: "utf8", stdio: ["ignore", "pipe", "pipe"], ...opts }).trim();
const tryGh = (args) => {
  try {
    return gh(args);
  } catch {
    return null;
  }
};

// 1. Expected repository and visibility (public since 2026-11-29, by the owner's decision).
const EXPECTED_REPO = "pawel-kowalczuk/personal-markdown-editor";
const EXPECTED_VISIBILITY = "PUBLIC";
const repo = JSON.parse(gh(["repo", "view", "--json", "nameWithOwner,visibility"]));
if (repo.nameWithOwner !== EXPECTED_REPO) throw new Error(`Unexpected repository ${repo.nameWithOwner} (expected ${EXPECTED_REPO}).`);
if (repo.visibility !== EXPECTED_VISIBILITY) throw new Error(`Repository is ${repo.visibility}, expected ${EXPECTED_VISIBILITY} – visibility is changed only by the owner; update EXPECTED_VISIBILITY and AGENTS.md together.`);
// Release notes and assets are public: never upload anything except the installer and its checksum.

// 2. Asset with a stable ASCII name (GitHub rewrites spaces and non-ASCII characters).
const ext = installer.toLowerCase().endsWith(".dmg") ? ".dmg" : installer.toLowerCase().endsWith(".msi") ? ".msi" : ".exe";
const arch = platform === "windows" ? "x64" : /aarch64|arm64/i.test(installer) ? "arm64" : /universal/i.test(installer) ? "universal" : "x64";
const assetName = `markdown-editor_${version}_${platform}_${arch}${platform === "windows" ? "-setup" : ""}${ext}`;
const sha = createHash("sha256").update(readFileSync(installer)).digest("hex").toUpperCase();
const sizeMb = (statSync(installer).size / 1048576).toFixed(2);
const work = join(tmpdir(), `mde-release-${version}-${platform}`);
mkdirSync(work, { recursive: true });
const assetPath = join(work, assetName);
copyFileSync(installer, assetPath);
const shaPath = join(work, `${assetName}.sha256`);
writeFileSync(shaPath, `${sha}  ${assetName}\n`);
const platformLabel = platform === "windows" ? "Windows (x64)" : `macOS (${arch})`;
const label = `Instalator ${platformLabel} – Markdown editor by Paweł Kowalczuk ${version}`;
const checksumLine = `| ${platformLabel} | \`${assetName}\` | ${sizeMb} MB | \`${sha}\` |`;

const tag = `v${version}`;
const existing = tryGh(["release", "view", tag, "--json", "body,assets"]);
if (existing) {
  // 3a. Release exists: add this platform (never overwrite).
  const rel = JSON.parse(existing);
  if (rel.assets.some((a) => a.name === assetName)) throw new Error(`Release ${tag} already contains ${assetName} – nothing overwritten.`);
  gh(["release", "upload", tag, `${assetPath}#${label}`, shaPath]);
  let body = rel.body;
  body = body.includes("| Platforma |") ? body.replace(/(\| Platforma \|[^\n]*\n\|[-| ]+\|\n(?:\|[^\n]*\n)*)/, (t) => t + checksumLine + "\n") : `${body}\n\n${checksumLine}\n`;
  const notes = join(work, "notes.md");
  writeFileSync(notes, body);
  gh(["release", "edit", tag, "--notes-file", notes]);
  console.log(`Added ${platformLabel} installer to existing release ${tag} (SHA-256 ${sha}).`);
} else {
  // 3b. New release with notes from CHANGELOG.md.
  const changelog = readFileSync(join(root, "CHANGELOG.md"), "utf8");
  const m = changelog.match(new RegExp(`^## ${version.replace(/\./g, "\\.")}[^\\n]*\\n([\\s\\S]*?)(?=^## |(?![\\s\\S]))`, "m"));
  const changes = m ? m[1].trim() : "Szczegóły w CHANGELOG.md.";
  const target = execFileSync("git", ["rev-parse", "--verify", `${commit ?? "HEAD"}^{commit}`], { cwd: root, encoding: "utf8" }).trim();
  // The commit must already be on GitHub (pushed), otherwise the tag cannot point at it.
  if (!tryGh(["api", `repos/{owner}/{repo}/commits/${target}`, "--jq", ".sha"])) throw new Error(`Commit ${target} is not on GitHub – push it first.`);
  const body = `${changes}

## Instalatory i sumy kontrolne SHA-256

| Platforma | Plik | Rozmiar | SHA-256 |
|---|---|---|---|
${checksumLine}

Instalatory nie są podpisane cyfrowo (Windows SmartScreen / macOS Gatekeeper mogą wyświetlić ostrzeżenie). Aktualizacja zachowuje ustawienia, sesję, kopie robocze i skojarzenia plików.
`;
  const notes = join(work, "notes.md");
  writeFileSync(notes, body);
  gh(["release", "create", tag, `${assetPath}#${label}`, shaPath, "--target", target, "--title", `Markdown editor by Paweł Kowalczuk ${version}`, "--notes-file", notes]);
  console.log(`Created release ${tag} at ${target.slice(0, 7)} with ${platformLabel} installer (SHA-256 ${sha}).`);
}
console.log(`Local copy must stay in release/${platform}/${basename(installer)}`);
