// Screenshots of the tab bar with the "+" (new document) button, normal and hovered.
import { writeFileSync, mkdirSync, rmSync } from "node:fs";
import { join, dirname } from "node:path";
import { fileURLToPath } from "node:url";
import { App, WORK, sleep } from "./driver.mjs";

const root = join(dirname(fileURLToPath(import.meta.url)), "..", "..");
const EXE = process.env.MDE_EXE ?? join(root, "src-tauri", "target", "release", "markdown-editor.exe");
const out = join(WORK, "screens");
mkdirSync(out, { recursive: true });
const dataDir = join(WORK, "screens-tabs-appdata");
rmSync(dataDir, { recursive: true, force: true });
const app = new App(EXE, { dataDir, args: [join(root, "README.md"), join(root, "CHANGELOG.md")] });
await app.start();
const shot = async (name) => writeFileSync(join(out, `${name}.png`), Buffer.from(await app.screenshot(), "base64"));
try {
  await sleep(500);
  await shot("12-tabs-plus");
  const p = await app.exec("const r=document.querySelector('.tab-new').getBoundingClientRect(); return {x: Math.round(r.left+r.width/2), y: Math.round(r.top+r.height/2)}");
  await app.pointer([{ type: "pointerMove", x: p.x, y: p.y, origin: "viewport" }]);
  await sleep(800);
  await shot("13-tabs-plus-hover");
} finally {
  await app.stop(true);
}
console.log("screens in", out);
