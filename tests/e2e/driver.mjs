// Minimal W3C WebDriver client for tauri-driver + msedgedriver (no external deps).
import { spawn, execSync } from "node:child_process";
import { mkdirSync, existsSync } from "node:fs";
import { join, dirname } from "node:path";
import { fileURLToPath } from "node:url";
import { homedir } from "node:os";

const here = dirname(fileURLToPath(import.meta.url));
export const WORK = join(here, ".work");
export const NATIVE_DRIVER = join(WORK, "driver", "msedgedriver.exe");
export const TAURI_DRIVER = join(homedir(), ".cargo", "bin", "tauri-driver.exe");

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

export const KEY = { CTRL: "", SHIFT: "", ALT: "", ENTER: "", TAB: "", LEFT: "", RIGHT: "", UP: "", DOWN: "", HOME: "", END: "", ESC: "", BACKSPACE: "" };

export function exists(p) {
  return existsSync(p);
}
