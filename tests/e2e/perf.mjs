// Performance measurements in the real application (release build, WebView2).
// Requires generated data: npm run testdata
import { writeFileSync, mkdirSync, readdirSync, rmSync } from "node:fs";
import { join, dirname } from "node:path";
import { fileURLToPath } from "node:url";
import { cpus, totalmem, release } from "node:os";
import { App, WORK, sleep } from "./driver.mjs";

const here = dirname(fileURLToPath(import.meta.url));
const root = join(here, "..", "..");
const EXE = process.env.MDE_EXE ?? join(root, "src-tauri", "target", "release", "markdown-editor.exe");
const gen = join(root, "test-data", "generated");
const dataDir = join(WORK, "perf-appdata");
rmSync(dataDir, { recursive: true, force: true });

const median = (a) => {
  const s = [...a].sort((x, y) => x - y);
  return s[Math.floor(s.length / 2)];
};
const r1 = (x) => Math.round(x * 10) / 10;

async function measureDoc(app, label) {
  // Initial render time after opening.
  const out = { doc: label };
  // Typing: time for the editor transaction + next frame, and time until the preview shows it.
  const keyLat = [];
  const previewLat = [];
  const text = await app.hook("text");
  const mid = Math.floor(text.length / 2);
  await app.hook("setSelection", mid, mid);
  await sleep(300);
  for (let i = 0; i < 12; i++) {
    const r = await app.execAsync(`
      const cb = arguments[0]; const M = window.__MDE__;
      const t0 = performance.now();
      M.typeText('x');
      const tKey = performance.now() - t0;
      requestAnimationFrame(() => {
        const tFrame = performance.now() - t0;
        const target = M.revision();
        const poll = () => {
          const r = M.rendered();
          if (r.revision === target) cb({ tKey, tFrame, tPreview: performance.now() - t0, parse: r.parseMs, render: r.renderMs });
          else if (performance.now() - t0 > 20000) cb({ tKey, tFrame, tPreview: -1 });
          else setTimeout(poll, 2);
        };
        poll();
      });`);
    keyLat.push(r.tFrame);
    previewLat.push(r.tPreview);
    out.parseMs = r1(r.parse);
    out.domMs = r1(r.render);
    await sleep(120);
  }
  out.keystrokeToFrameMs = r1(median(keyLat));
  out.keystrokeToPreviewMs = r1(median(previewLat));
  // Paste of a larger fragment (~20 KB)
  const paste = await app.execAsync(`
    const cb = arguments[0]; const M = window.__MDE__;
    const chunk = ('Wklejony akapit z **pogrubieniem** i [linkiem](https://example.com). '.repeat(4) + '\\n\\n').repeat(60);
    const t0 = performance.now(); M.typeText(chunk); const tKey = performance.now() - t0;
    const target = M.revision();
    const poll = () => { const r = M.rendered(); if (r.revision === target) cb({ tKey, tPreview: performance.now() - t0 }); else setTimeout(poll, 2); };
    poll();`);
  out.paste20kbEditorMs = r1(paste.tKey);
  out.paste20kbPreviewMs = r1(paste.tPreview);
  // Scroll the editor through the document: average frame time while syncing.
  const scroll = await app.execAsync(`
    const cb = arguments[0]; const s = document.querySelector('.cm-scroller');
    s.dispatchEvent(new WheelEvent('wheel', {bubbles: true}));
    let frames = 0, worst = 0, last = performance.now(); const t0 = last;
    const step = () => { const now = performance.now(); worst = Math.max(worst, now - last); last = now; frames++;
      s.scrollTop += 400; if (frames < 60) requestAnimationFrame(step); else cb({ avg: (now - t0) / frames, worst }); };
    requestAnimationFrame(step);`);
  out.scrollAvgFrameMs = r1(scroll.avg);
  out.scrollWorstFrameMs = r1(scroll.worst);
  // Selection sync cost
  const sel = await app.execAsync(`
    const cb = arguments[0]; const M = window.__MDE__; const n = M.text().length;
    const t0 = performance.now(); for (let i = 0; i < 50; i++) M.setSelection(Math.floor(n/2) + i, Math.floor(n/2) + i + 40, false);
    cb((performance.now() - t0) / 50);`);
  out.selectionSyncMs = r1(sel);
  await app.hook("run", "edit.undo");
  return out;
}

const results = { exe: EXE, date: new Date().toISOString(), env: { cpu: cpus()[0].model, cores: cpus().length, ramGB: Math.round(totalmem() / 2 ** 30), os: `Windows ${release()}` }, docs: [] };

const app = new App(EXE, { dataDir, args: [join(gen, "typical-30kb.md")] });
await app.start();
try {
  for (const [file, label] of [
    ["typical-30kb.md", "typowy 30 KB"],
    ["long-250kb.md", "długi 250 KB"],
    ["large-1mb.md", "duży 1 MB"],
  ]) {
    const t0 = Date.now();
    await app.hook("openFile", join(gen, file));
    await app.waitFor(async () => {
      const r = await app.hook("rendered");
      const st = await app.state();
      return r.docId === st.activeId && r.revision === (await app.hook("revision"));
    }, 30000, 20);
    const openMs = Date.now() - t0;
    const m = await measureDoc(app, label);
    m.openAndFirstRenderMs = openMs;
    results.docs.push(m);
    console.log(m);
  }
  // 20-document session: tab switching
  const sess = join(gen, "session20");
  for (const f of readdirSync(sess)) await app.hook("openFile", join(sess, f));
  await sleep(1500);
  const sw = await app.execAsync(`
    const cb = arguments[0]; const M = window.__MDE__; const times = [];
    let i = 0;
    const next = () => {
      const t0 = performance.now(); M.run('tab.next');
      requestAnimationFrame(() => { requestAnimationFrame(() => { times.push(performance.now() - t0); if (++i < 40) setTimeout(next, 150); else cb(times); }); });
    };
    next();`);
  results.tabs = { open: (await app.state()).docs.length, switchMedianMs: r1(median(sw)), switchMaxMs: r1(Math.max(...sw)) };
  // Preview after a tab switch (time until correct preview shown)
  const swPrev = await app.execAsync(`
    const cb = arguments[0]; const M = window.__MDE__; const t0 = performance.now(); M.run('tab.next');
    const poll = () => { const r = M.rendered(); const s = M.state(); if (r.docId === s.activeId && r.revision === M.revision()) cb(performance.now() - t0); else setTimeout(poll, 2); };
    poll();`);
  results.tabs.switchToPreviewMs = r1(swPrev);
  console.log(results.tabs);
  // 1000-file tree
  const t0 = Date.now();
  await app.hook("openFolder", join(gen, "tree1000"));
  await app.waitFor(async () => (await app.exec("return document.querySelectorAll('.tree-row').length")) > 0, 10000, 20);
  results.tree = { openFolderMs: Date.now() - t0 };
  const search = await app.execAsync(`
    const cb = arguments[0]; const inp = document.querySelector('.side-search input');
    const setter = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set;
    const t0 = performance.now(); setter.call(inp, 'notatka-55'); inp.dispatchEvent(new Event('input', {bubbles: true}));
    const poll = () => { const n = document.querySelectorAll('.search-path').length; if (n >= 10) cb({ ms: performance.now() - t0, n }); else if (performance.now() - t0 > 10000) cb({ ms: -1, n }); else setTimeout(poll, 5); };
    poll();`);
  results.tree.searchMs = r1(search.ms);
  results.tree.searchHits = search.n;
  console.log(results.tree);
  // Memory (JS heap of the WebView; process working set measured separately)
  results.jsHeapMB = await app.exec("return performance.memory ? Math.round(performance.memory.usedJSHeapSize / 1048576) : null");
} finally {
  // Working set of the app process and all its descendants (WebView2 browser, renderer, GPU...).
  const ws = (await import("node:child_process"))
    .execSync(`powershell -NoProfile -ExecutionPolicy Bypass -File "${join(root, "scripts", "app-memory.ps1")}"`)
    .toString()
    .trim();
  results.workingSetMB = Number(ws);
  await app.stop(true);
}
mkdirSync(WORK, { recursive: true });
writeFileSync(join(WORK, "perf.json"), JSON.stringify(results, null, 2));
console.log(JSON.stringify(results, null, 2));
