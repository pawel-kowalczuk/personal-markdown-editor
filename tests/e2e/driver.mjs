// Minimal W3C WebDriver client (no external deps). Two drivers:
//  - Windows (default): tauri-driver + msedgedriver,
//  - "embedded" (macOS always, Windows with MDE_DRIVER=embedded): the W3C WebDriver server
//    built into the E2E test build (cargo feature `e2e`, tauri-plugin-wdio-webdriver,
//    the embedded provider of @wdio/tauri-service). The app is started directly with
//    TAURI_WEBDRIVER_PORT; installers never contain this server.
import { spawn, execSync } from "node:child_process";
import { mkdirSync, existsSync } from "node:fs";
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

/** Kills all app processes started by the tests (never used outside the E2E runner). */
export function killAll() {
  try {
    if (process.platform === "win32") execSync(`taskkill /F /IM ${PROC_NAME}.exe`, { stdio: "ignore" });
    else execSync(`pkill -9 -x ${PROC_NAME}`, { stdio: "ignore" });
  } catch {}
}

/** Number of running app processes. */
export function countProcesses() {
  try {
    if (process.platform === "win32") return execSync(`tasklist /FI "IMAGENAME eq ${PROC_NAME}.exe" /NH`).toString().split(/\r?\n/).filter((l) => l.includes(PROC_NAME)).length;
    return execSync(`pgrep -x ${PROC_NAME}`).toString().trim().split(/\n/).filter(Boolean).length;
  } catch {
    return 0;
  }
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
    await sleep(400);
    return this;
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
    return this.req("POST", this.s(`/element/${el}/click`), {});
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
      try {
        execSync("taskkill /F /IM markdown-editor.exe", { stdio: "ignore" });
      } catch {}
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
