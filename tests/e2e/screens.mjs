// Captures screenshots of the real app in representative states for visual review.
import { writeFileSync, mkdirSync, rmSync, copyFileSync } from "node:fs";
import { join, dirname } from "node:path";
import { fileURLToPath } from "node:url";
import { App, WORK, sleep } from "./driver.mjs";

const root = join(dirname(fileURLToPath(import.meta.url)), "..", "..");
const EXE = process.env.MDE_EXE ?? join(root, "src-tauri", "target", "release", "markdown-editor.exe");
const out = join(WORK, "screens");
rmSync(out, { recursive: true, force: true });
mkdirSync(out, { recursive: true });
const ws = join(WORK, "screens-ws");
rmSync(ws, { recursive: true, force: true });
mkdirSync(join(ws, "notatki"), { recursive: true });
copyFileSync(join(root, "test-data", "manual", "Przykład ąę.md"), join(ws, "Przykład ąę.md"));
writeFileSync(join(ws, "README.md"), "# Projekt\n\nOpis.\n");
writeFileSync(join(ws, "notatki", "spotkanie.md"), "# Spotkanie\n");

const app = new App(EXE, { dataDir: join(WORK, "screens-appdata"), args: [join(ws, "README.md"), join(ws, "Przykład ąę.md")] });
await app.start();
const shot = async (name) => {
  await sleep(350);
  writeFileSync(join(out, `${name}.png`), Buffer.from(await app.screenshot(), "base64"));
};
try {
  await app.hook("openFolder", ws);
  await sleep(600);
  const text = await app.hook("text");
  const i = text.indexOf("ważna informacja");
  await app.hook("setSelection", i, i + 16);
  await shot("01-deepdark-selection-sync");
  await app.exec("document.querySelectorAll('.menubar-item')[3].dispatchEvent(new MouseEvent('mousedown', {bubbles:true}))");
  await shot("02-menu-widok");
  await app.exec("document.dispatchEvent(new MouseEvent('mousedown', {bubbles:true}))");
  await app.hook("run", "view.themeDark");
  await shot("03-dark");
  await app.hook("run", "view.themeDeepDark");
  await app.hook("selectInPreview", "Zażółć", 0);
  await shot("04-preview-to-editor");
  await app.hook("clearPreviewSelection");
  await app.hook("run", "app.settings");
  await shot("05-settings-look");
  await app.exec("[...document.querySelectorAll('.settings-nav button')].find(b=>b.textContent==='Kolory').click()");
  await sleep(100);
  await app.exec("document.querySelector('.swatch-btn').click()");
  await shot("06-settings-colors-picker");
  await app.exec("document.dispatchEvent(new MouseEvent('mousedown', {bubbles:true}))");
  await app.exec("[...document.querySelectorAll('.settings-nav button')].find(b=>b.textContent==='Czcionki').click()");
  await shot("07-settings-fonts");
  await app.exec("document.querySelector('.dialog-title .tool').click()");
  await app.hook("typeText", "zmiana ");
  writeFileSync(join(ws, "Przykład ąę.md"), "zmiana zewnętrzna\n");
  await app.waitFor(async () => !!(await app.exec("return document.querySelector('.banner.warn')")), 6000);
  await shot("08-conflict-banner");
  await app.hook("run", "fmt.link");
  await shot("09-link-dialog");
  await app.keys([""]);
  await app.hook("run", "file.close");
  await app.waitFor(async () => (await app.state()).dialogs.length > 0);
  await shot("10-unsaved-close");
  await app.hook("answerDialog", "cancel");
  await app.hook("run", "view.previewOnly");
  await shot("11-preview-only");
  await app.hook("run", "view.both");
} finally {
  await app.stop(true);
}
console.log("screens in", out);
