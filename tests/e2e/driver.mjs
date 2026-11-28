// Minimal W3C WebDriver client (no external deps). Two drivers:
//  - Windows (default): tauri-driver + msedgedriver,
//  - "embedded" (macOS always, Windows with MDE_DRIVER=embedded): the W3C WebDriver server
//    built into the E2E test build (cargo feature `e2e`, tauri-plugin-wdio-webdriver,
//    the embedded provider of @wdio/tauri-service). The app is started directly with
//    TAURI_WEBDRIVER_PORT; installers never contain this server.
import { spawn, execSync } from "node:child_process";
import { mkdirSync, existsSync, realpathSync } from "node:fs";
import { join, dirname } from "node:path";
import { fileURLToPath } from "node:url";
import { homedir } from "node:os";

const here = dirname(fileURLToPath(import.meta.url));
export const WORK = join(here, ".work");
export const NATIVE_DRIVER = join(WORK, "driver", "msedgedriver.exe");
export const TAURI_DRIVER = join(homedir(), ".cargo", "bin", "tauri-driver.exe");
export const IS_MAC = process.platform === "darwin";
export const EMBEDDED = IS_MAC || process.env.MDE_DRIVER === "embedded";
/** Name of the app process (for counting/killing test instances). */
export const PROC_NAME = "markdown-editor";

/** Executable under test; only processes of THIS file are counted or killed, so an
 *  installed copy of the app that the user is running is never touched. */
let testExe = null;
export function setTestExe(p) {
  // Full long path (Windows short 8.3 names such as PAWE~1 are expanded) for exact comparison.
  try {
    testExe = realpathSync.native(p);
  } catch {
    testExe = p;
  }
}

/** PIDs of running processes of the tested executable. */
export function testPids() {
  if (!testExe) return [];
  try {
    if (process.platform === "win32") {
      // Processes report the path they were started with (possibly 8.3 short names): compare long paths.
      const ps = "[Console]::OutputEncoding=[Text.Encoding]::UTF8; Get-Process -Name " + PROC_NAME + " -ErrorAction SilentlyContinue | ForEach-Object { [string]$_.Id + '|' + $_.Path }";
      const rows = execSync('powershell -NoProfile -Command "' + ps + '"').toString("utf8").split(/\r?\n/).map((x) => x.trim()).filter(Boolean);
      const long = (p) => {
        try {
          return realpathSync.native(p).toLowerCase();
        } catch {
          return String(p).toLowerCase();
        }
      };
      const want = testExe.toLowerCase();
      return rows.map((r) => r.split("|")).filter(([, p]) => p && long(p) === want).map(([id]) => id);
    }
    // macOS: full command line of the test binary.
    const re = "^" + testExe.replace(/[.*+?^${}()|[\]\\]/g, "\\$&") + "( |$)";
    return execSync("pgrep -f " + JSON.stringify(re) + " || true").toString().trim().split(/\n/).filter(Boolean);
  } catch {
    return [];
  }
}

/** Kills processes of the tested executable only. */
export function killAll() {
  for (const pid of testPids()) {
    try {
      process.kill(Number(pid), "SIGKILL");
    } catch {}
  }
}

/** Number of running processes of the tested executable. */
export function countProcesses() {
  return testPids().length;
}

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
export { sleep };

let portSeq = 4444;

export class App {
  constructor(exe, { dataDir, args = [], env = {} }) {
    this.exe = exe;
    this.dataDir = dataDir;
    this.args = args;
    this.env = env;
    this.port = portSeq++;
    this.base = `http://127.0.0.1:${this.port}`;
  }

  async start() {
    mkdirSync(this.dataDir, { recursive: true });
    if (EMBEDDED) return this.startEmbedded();
    this.driver = spawn(TAURI_DRIVER, ["--port", String(this.port), "--native-port", String(this.port + 1000), "--native-driver", NATIVE_DRIVER], {
      env: { ...process.env, MDE_TEST: "1", MDE_DATA_DIR: this.dataDir, ...this.env },
      stdio: "ignore",
    });
    for (let i = 0; i < 50; i++) {
      try {
        await fetch(`${this.base}/status`);
        break;
      } catch {
        await sleep(100);
      }
    }
    const res = await this.req("POST", "/session", {
      capabilities: { alwaysMatch: { "tauri:options": { application: this.exe, args: this.args } } },
    });
    this.session = res.sessionId;
    // Wait for the app to finish start-up.
    for (let i = 0; i < 100; i++) {
      const ok = await this.exec("return !!(window.__MDE__ && window.__MDE__.state().docs !== undefined)").catch(() => false);
      if (ok) break;
      await sleep(100);
    }
    // msedgedriver does not forward command-line arguments to WebView2 apps, so files
    // are opened through the app's own open path (same code as CLI/Explorer).
    for (const a of this.args) await this.hook("openFile", a);
    await sleep(400);
    return this;
  }

  async startEmbedded() {
    this.port = 4445 + (portSeq % 200);
    this.base = `http://127.0.0.1:${this.port}`;
    this.proc = spawn(this.exe, this.args, {
      env: { ...process.env, MDE_TEST: "1", MDE_DATA_DIR: this.dataDir, TAURI_WEBDRIVER_PORT: String(this.port), ...this.env },
      stdio: "ignore",
    });
    this.exited = false;
    this.proc.on("exit", () => (this.exited = true));
    let up = false;
    for (let i = 0; i < 300 && !up; i++) {
      try {
        up = (await fetch(`${this.base}/status`)).ok;
      } catch {
        await sleep(100);
      }
    }
    if (!up) throw new Error(`embedded WebDriver server did not start on port ${this.port}`);
    const res = await this.req("POST", "/session", { capabilities: { alwaysMatch: {} } });
    this.session = res.sessionId;
    for (let i = 0; i < 150; i++) {
      const ok = await this.exec("return !!(window.__MDE__ && window.__MDE__.state().docs !== undefined)").catch(() => false);
      if (ok) break;
      await sleep(100);
    }
    // macOS does not let a process started from a background shell become the active app,
    // so its window has no keyboard focus (document.hasFocus() is false). Activate it like a
    // user would (LaunchServices; System Events as a fallback) and wait for focus.
    if (IS_MAC) await this.activate();
    await sleep(400);
    return this;
  }

  async activate() {
    const bundle = process.env.MDE_APP_BUNDLE;
    const ways = [
      () => bundle && execSync(`open -a "${bundle}"`, { timeout: 10000, stdio: "ignore" }),
      () => execSync(`osascript -e 'tell application "System Events" to set frontmost of (first process whose unix id is ${this.proc.pid}) to true'`, { timeout: 15000, stdio: "ignore" }),
    ];
    for (let attempt = 0; attempt < 6; attempt++) {
      if (await this.exec("return document.hasFocus() && document.visibilityState === 'visible'").catch(() => false)) return true;
      try {
        ways[attempt % 2]();
      } catch {}
      await sleep(500);
    }
    return false;
  }

  async req(method, path, body) {
    const r = await fetch(`${this.base}${path}`, {
      method,
      headers: { "content-type": "application/json" },
      body: body ? JSON.stringify(body) : undefined,
    });
    const j = await r.json().catch(() => ({}));
    if (!r.ok || (j.value && j.value.error)) throw new Error(`${method} ${path}: ${JSON.stringify(j.value ?? j).slice(0, 400)}`);
    return j.value ?? j;
  }

  s(path) {
    return `/session/${this.session}${path}`;
  }

  exec(script, ...args) {
    return this.req("POST", this.s("/execute/sync"), { script, args });
  }

  execAsync(script, ...args) {
    return this.req("POST", this.s("/execute/async"), { script, args });
  }

  /** Calls window.__MDE__[name](...args). */
  hook(name, ...args) {
    return this.execAsync(
      "const cb = arguments[arguments.length-1]; const [n, a] = [arguments[0], arguments[1]]; Promise.resolve(window.__MDE__[n](...a)).then(v => cb({ok:true, v}), e => cb({ok:false, e:String(e)}));",
      name,
      args,
    ).then((r) => {
      if (!r.ok) throw new Error(r.e);
      return r.v;
    });
  }

  state() {
    return this.hook("state");
  }

  async find(css) {
    const r = await this.req("POST", this.s("/element"), { using: "css selector", value: css });
    return Object.values(r)[0];
  }

  async findAll(css) {
    const r = await this.req("POST", this.s("/elements"), { using: "css selector", value: css });
    return r.map((e) => Object.values(e)[0]);
  }

  click(el) {
    if (!EMBEDDED) return this.req("POST", this.s(`/element/${el}/click`), {});
    // The embedded driver's click ends with el.focus(), which a real click on a button does
    // not do (it would steal focus from the editor). Emulate a user click instead: mouse
    // events at the element's centre; only text fields/editable content take focus.
    return this.exec(
      `const el = arguments[0]; el.scrollIntoView({ block: 'nearest' }); const r = el.getBoundingClientRect();
       const o = { bubbles: true, cancelable: true, composed: true, clientX: r.left + r.width / 2, clientY: r.top + r.height / 2, button: 0, detail: 1 };
       el.dispatchEvent(new PointerEvent('pointerdown', o)); const down = el.dispatchEvent(new MouseEvent('mousedown', o));
       const editable = el.isContentEditable || el instanceof HTMLInputElement || el instanceof HTMLTextAreaElement || el instanceof HTMLSelectElement;
       if (down && editable) el.focus();
       el.dispatchEvent(new PointerEvent('pointerup', o)); el.dispatchEvent(new MouseEvent('mouseup', o)); el.dispatchEvent(new MouseEvent('click', o));`,
      { "element-6066-11e4-a52e-4f735466cecf": el },
    );
  }

  sendKeys(el, text) {
    return this.req("POST", this.s(`/element/${el}/value`), { text });
  }

  /** Raw keyboard actions; keys use WebDriver codes (e.g. "" = Control). */
  async keys(seq) {
    const actions = [];
    for (const k of seq) {
      if (typeof k === "number") actions.push({ type: "pause", duration: k });
      else if (k.down) actions.push({ type: "keyDown", value: k.down });
      else if (k.up) actions.push({ type: "keyUp", value: k.up });
      else for (const ch of k) actions.push({ type: "keyDown", value: ch }, { type: "keyUp", value: ch });
    }
    await this.req("POST", this.s("/actions"), { actions: [{ type: "key", id: "kbd", actions }] });
    await this.req("DELETE", this.s("/actions"));
  }

  async pointer(actions) {
    await this.req("POST", this.s("/actions"), { actions: [{ type: "pointer", id: "mouse", parameters: { pointerType: "mouse" }, actions }] });
    await this.req("DELETE", this.s("/actions"));
  }

  // ---- Input helpers. With tauri-driver (Windows) they send native input. The embedded
  // driver (macOS) dispatches DOM events, which never create a text selection, scroll an
  // element or fire mouseover; there the helpers emulate the effect at DOM level
  // (documented in docs/TESTING.md as emulated input).

  /** Double-click selecting the word under the point. */
  async doubleClick(x, y) {
    if (!EMBEDDED) {
      return this.pointer([{ type: "pointerMove", x, y, origin: "viewport" }, { type: "pointerDown", button: 0 }, { type: "pointerUp", button: 0 }, { type: "pointerDown", button: 0 }, { type: "pointerUp", button: 0 }]);
    }
    await this.exec(
      `const [x, y] = arguments; const el = document.elementFromPoint(x, y);
       const o = { bubbles: true, cancelable: true, clientX: x, clientY: y, button: 0 };
       el.dispatchEvent(new PointerEvent('pointerdown', o)); el.dispatchEvent(new MouseEvent('mousedown', { ...o, detail: 2 }));
       const r = document.caretRangeFromPoint(x, y); const s = document.getSelection();
       s.removeAllRanges(); s.addRange(r); s.modify('move', 'backward', 'word'); s.modify('extend', 'forward', 'word');
       // Like a native double-click: the word without the trailing space.
       const t = s.toString(); const tr = t.length - t.trimEnd().length; for (let i = 0; i < tr; i++) s.modify('extend', 'backward', 'character');
       el.dispatchEvent(new PointerEvent('pointerup', o)); el.dispatchEvent(new MouseEvent('mouseup', { ...o, detail: 2 }));
       el.dispatchEvent(new MouseEvent('click', { ...o, detail: 2 })); el.dispatchEvent(new MouseEvent('dblclick', { ...o, detail: 2 }));`,
      x,
      y,
    );
  }

  /** Single click at a point (collapses the selection there). */
  async clickAt(x, y) {
    if (!EMBEDDED) return this.pointer([{ type: "pointerMove", x, y, origin: "viewport" }, { type: "pointerDown", button: 0 }, { type: "pointerUp", button: 0 }]);
    await this.exec(
      `const [x, y] = arguments; const el = document.elementFromPoint(x, y);
       const o = { bubbles: true, cancelable: true, clientX: x, clientY: y, button: 0, detail: 1 };
       el.dispatchEvent(new PointerEvent('pointerdown', o)); el.dispatchEvent(new MouseEvent('mousedown', o));
       const r = document.caretRangeFromPoint(x, y); const s = document.getSelection(); s.removeAllRanges(); s.addRange(r);
       el.dispatchEvent(new PointerEvent('pointerup', o)); el.dispatchEvent(new MouseEvent('mouseup', o)); el.dispatchEvent(new MouseEvent('click', o));`,
      x,
      y,
    );
  }

  /** Mouse wheel over a point (scrolls the scrollable element under it). */
  async scrollAt(x, y, deltaY) {
    if (!EMBEDDED) return this.wheel(x, y, deltaY);
    await this.exec(
      `const [x, y, dy] = arguments; let el = document.elementFromPoint(x, y);
       el.dispatchEvent(new WheelEvent('wheel', { bubbles: true, cancelable: true, clientX: x, clientY: y, deltaY: dy }));
       while (el && !(el.scrollHeight > el.clientHeight && /(auto|scroll)/.test(getComputedStyle(el).overflowY))) el = el.parentElement;
       (el || document.scrollingElement).scrollBy(0, dy);`,
      x,
      y,
      deltaY,
    );
  }

  /** Moves the mouse over a point (hover). */
  async hover(x, y) {
    await this.pointer([{ type: "pointerMove", x, y, origin: "viewport" }]);
    if (EMBEDDED) {
      await this.exec(
        `const [x, y] = arguments; const el = document.elementFromPoint(x, y);
         for (const t of ['pointerover', 'mouseover']) el.dispatchEvent(new MouseEvent(t, { bubbles: true, clientX: x, clientY: y }));`,
        x,
        y,
      );
    }
  }

  /** Replaces the value of a text field as typed text (selected content is replaced). */
  async typeInto(css, text) {
    if (!EMBEDDED) {
      await this.exec("const i=document.querySelector(arguments[0]); i.focus(); i.select();", css);
      return this.sendKeys(await this.find(css), text);
    }
    await this.exec(
      `const [css, text] = arguments; const i = document.querySelector(css); i.focus(); i.select();
       if (!document.execCommand('insertText', false, text)) {
         Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set.call(i, text);
         i.dispatchEvent(new InputEvent('input', { bubbles: true, inputType: 'insertText', data: text }));
       }`,
      css,
      text,
    );
  }

  async wheel(x, y, deltaY) {
    await this.req("POST", this.s("/actions"), {
      actions: [{ type: "wheel", id: "wheel", actions: [{ type: "scroll", x, y, deltaX: 0, deltaY, duration: 100 }] }],
    });
  }

  async screenshot() {
    return this.req("GET", this.s("/screenshot"));
  }

  async waitFor(fn, timeout = 5000, interval = 100) {
    const t0 = Date.now();
    let last;
    while (Date.now() - t0 < timeout) {
      last = await fn().catch((e) => (last = e, false));
      if (last) return last;
      await sleep(interval);
    }
    return last;
  }

  async stop(kill = false) {
    if (EMBEDDED) {
      if (!kill) {
        await this.req("DELETE", this.s("")).catch(() => {});
        this.proc?.kill("SIGTERM");
      } else this.proc?.kill("SIGKILL");
      for (let i = 0; i < 50 && !this.exited; i++) await sleep(100);
      if (!this.exited) this.proc?.kill("SIGKILL");
      await sleep(300);
      return;
    }
    if (kill) {
      killAll();
    } else {
      await this.req("DELETE", this.s("")).catch(() => {});
    }
    this.driver?.kill();
    await sleep(500);
    try {
      execSync("taskkill /F /IM msedgedriver.exe", { stdio: "ignore" });
    } catch {}
  }
}

// WebDriver key codes. CTRL is the platform's primary modifier (Control on Windows,
// ⌘ Meta on macOS); CONTROL is always the physical Control key.
export const KEY = {
  CTRL: IS_MAC ? "" : "",
  CONTROL: "",
  META: "",
  SHIFT: "",
  ALT: "",
  ENTER: "",
  TAB: "",
  LEFT: "",
  RIGHT: "",
  UP: "",
  DOWN: "",
  HOME: "",
  END: "",
  ESC: "",
  BACKSPACE: "",
};

export function exists(p) {
  return existsSync(p);
}
