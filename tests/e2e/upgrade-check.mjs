// Launches an installed build against a COPY of real user data and checks that the
// settings and session written by the previous version are loaded unchanged.
// Usage: node tests/e2e/upgrade-check.mjs <exe> <data-copy-dir>
import { readFileSync, existsSync } from "node:fs";
import { join } from "node:path";
import { App, sleep } from "./driver.mjs";

const [exe, dataDir] = process.argv.slice(2);
const settings = JSON.parse(readFileSync(join(dataDir, "settings.json"), "utf8"));
const session = JSON.parse(readFileSync(join(dataDir, "session.json"), "utf8"));
const app = new App(exe, { dataDir });
await app.start();
const results = [];
const canon = (v) => JSON.stringify(v, (_k, x) => (x && typeof x === "object" && !Array.isArray(x) ? Object.fromEntries(Object.keys(x).sort().map((k) => [k, x[k]])) : x));
const same = (a, b) => canon(a) === canon(b);
const check = (name, ok, detail = "") => results.push({ name, ok, detail });
try {
  await sleep(1500);
  const st = await app.state();
  check("motyw", st.settings.theme === settings.theme, `${st.settings.theme}`);
  check("nadpisania kolorów", same(st.settings.themeOverrides, settings.themeOverrides ?? { deepDark: {}, dark: {} }));
  check("czcionki", same(st.settings.fonts, settings.fonts));
  check("układ paneli", same(st.settings.layout, settings.layout));
  check("synchronizacje i sesja", same([st.settings.sync, st.settings.restoreSession, st.settings.editor], [settings.sync, settings.restoreSession, settings.editor]));
  check("ostatnie pliki/foldery", JSON.stringify([st.settings.recentFiles, st.settings.recentFolders]) === JSON.stringify([settings.recentFiles, settings.recentFolders]));
  if (settings.restoreSession !== false) {
    const expected = session.docs.filter((d) => existsSync(d.path)).map((d) => d.path.toLowerCase());
    const opened = st.docs.filter((d) => d.path).map((d) => d.path.toLowerCase());
    check("zakładki z sesji", JSON.stringify(opened) === JSON.stringify(expected), `${opened.length}/${expected.length}`);
    const active = st.docs.find((d) => d.id === st.activeId);
    check("aktywna zakładka", !session.active || (active && active.path?.toLowerCase() === session.active.toLowerCase()) || !existsSync(session.active), active?.name ?? "-");
    check("folder roboczy", (st.workspace ?? null)?.toLowerCase() === (session.workspace && existsSync(session.workspace) ? session.workspace.toLowerCase() : undefined), st.workspace ?? "-");
  }
  check("brak zmian w dokumentach", st.docs.every((d) => !d.dirty || st.recoveryOpen));
} finally {
  await app.stop(true);
}
for (const r of results) console.log(`${r.ok ? "PASS" : "FAIL"}  ${r.name}${r.detail ? "  (" + r.detail + ")" : ""}`);
process.exit(results.every((r) => r.ok) ? 0 : 1);
