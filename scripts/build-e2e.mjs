// Builds the E2E TEST application (never an installer):
//  - frontend with test hooks (MDE_E2E=1),
//  - backend with cargo feature `e2e` (embedded W3C WebDriver server, test data folder),
//  - separate target folder src-tauri/target-e2e, so the production build in
//    src-tauri/target is never mixed with test code.
// Windows: target-e2e/release/markdown-editor.exe
// macOS:   target-e2e/release/bundle/macos/<productName>.app (needed for Finder/Apple Event tests)
//
//   node scripts/build-e2e.mjs
import { spawnSync } from "node:child_process";
import { join, dirname } from "node:path";
import { fileURLToPath } from "node:url";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
// MDE_E2E_TARGET_DIR overrides the folder (e.g. a local drive where build scripts can write).
const targetDir = process.env.MDE_E2E_TARGET_DIR || join(root, "src-tauri", "target-e2e");
// Own identifier: the test app is a separate single instance with its own data, so it can
// run while the user works in the installed app (same identifier would hand over to it).
const config = JSON.stringify({ identifier: "pl.pawelkowalczuk.markdowneditor.e2e" });
const args = ["tauri", "build", "--features", "e2e", "--config", process.platform === "win32" ? JSON.stringify(config) : config, ...(process.platform === "darwin" ? ["--bundles", "app"] : ["--no-bundle"])];
const r = spawnSync("npx", args, {
  cwd: root,
  stdio: "inherit",
  shell: process.platform === "win32",
  env: { ...process.env, MDE_E2E: "1", CARGO_TARGET_DIR: targetDir },
});
process.exit(r.status ?? 1);
