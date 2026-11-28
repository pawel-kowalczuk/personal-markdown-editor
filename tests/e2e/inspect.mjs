// Ad-hoc inspection helper: node tests/e2e/inspect.mjs "<js returning a value>" [file-or-folder...]
import { join, dirname } from "node:path";
import { fileURLToPath } from "node:url";
import { App, WORK, sleep } from "./driver.mjs";

const root = join(dirname(fileURLToPath(import.meta.url)), "..", "..");
const EXE = process.env.MDE_EXE ?? join(root, "src-tauri", "target", "release", "markdown-editor.exe");
const [script, ...paths] = process.argv.slice(2);
const folders = paths.filter((p) => !/\.\w+$/.test(p));
const files = paths.filter((p) => /\.\w+$/.test(p));
const app = new App(EXE, { dataDir: join(WORK, "inspect-appdata"), args: files });
await app.start();
try {
  for (const f of folders) await app.hook("openFolder", f);
  await sleep(800);
  console.log(JSON.stringify(await app.exec(script), null, 2));
} finally {
  await app.stop(true);
}
