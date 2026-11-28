// Starts an installed build with its normal data folder and prints what it loaded
// (used for the installer update test with the isolated test product).
// Usage: node tests/e2e/installed-data-check.mjs <exe> <data-dir>
import { App, sleep } from "./driver.mjs";

const [exe, dataDir] = process.argv.slice(2);
const app = new App(exe, { dataDir });
await app.start();
try {
  await sleep(1500);
  const st = await app.state();
  const accent = await app.exec("return getComputedStyle(document.documentElement).getPropertyValue('--accent').trim()");
  console.log(
    JSON.stringify(
      {
        theme: st.settings.theme,
        customThemes: st.settings.customThemes.map((t) => t.name),
        deepDarkOverride: st.settings.themeOverrides.deepDark.accent ?? null,
        accentInUse: accent,
        recentFiles: st.settings.recentFiles,
        recoveryOffered: st.recoveryEntries.map((e) => e.name),
      },
      null,
      2,
    ),
  );
} finally {
  await app.stop(true);
}
