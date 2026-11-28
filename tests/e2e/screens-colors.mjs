// Screenshots of Settings → Kolory with a colour-name tooltip shown (visual review).
import { writeFileSync, mkdirSync, rmSync } from "node:fs";
import { join, dirname } from "node:path";
import { fileURLToPath } from "node:url";
import { App, WORK, sleep } from "./driver.mjs";

const root = join(dirname(fileURLToPath(import.meta.url)), "..", "..");
const EXE = process.env.MDE_EXE ?? join(root, "src-tauri", "target", "release", "markdown-editor.exe");
const out = join(WORK, "screens");
mkdirSync(out, { recursive: true });
const dataDir = join(WORK, "screens-colors-appdata");
rmSync(dataDir, { recursive: true, force: true });
const app = new App(EXE, { dataDir });
await app.start();
const shot = async (name) => writeFileSync(join(out, `${name}.png`), Buffer.from(await app.screenshot(), "base64"));
try {
  await app.hook("run", "app.settings");
  await sleep(200);
  await app.exec("[...document.querySelectorAll('.settings-nav button')].find(b=>b.textContent==='Kolory').click()");
  await sleep(300);
  await shot("08-colors-groups");
  for (const [label, name] of [
    ["Separatory i obramowania", "09-tooltip-border"],
    ["Zaznaczenie synchronizowane", "10-tooltip-sync"],
  ]) {
    const p = await app.exec(
      `const e=[...document.querySelectorAll('.color-label')].find(x=>x.textContent.trim()===arguments[0]); e.scrollIntoView({block:'center'}); const r=e.getBoundingClientRect(); return {x: Math.round(r.left+10), y: Math.round(r.top+r.height/2)}`,
      label,
    );
    await app.pointer([{ type: "pointerMove", x: p.x, y: p.y, origin: "viewport" }]);
    await sleep(800);
    await shot(name);
    await app.pointer([{ type: "pointerMove", x: 5, y: 5, origin: "viewport" }]);
    await sleep(200);
  }
  await app.exec("document.querySelector('.settings-page').scrollTop = 99999");
  await sleep(200);
  await shot("11-colors-bottom");
} finally {
  await app.stop(true);
}
console.log("screens in", out);
