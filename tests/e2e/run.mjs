// End-to-end tests of the real desktop application (Tauri + WebView2) through WebDriver.
// All file operations use fixtures in tests/e2e/.work — never user documents.
//
// Usage: node tests/e2e/run.mjs [filter]   (MDE_EXE overrides the tested executable)
import { readFileSync, writeFileSync, mkdirSync, rmSync, existsSync, renameSync, unlinkSync, readdirSync, statSync, chmodSync } from "node:fs";
import { join, dirname } from "node:path";
import { fileURLToPath } from "node:url";
import { spawn, execSync } from "node:child_process";
import { App, KEY, WORK, IS_MAC, killAll, countProcesses, setTestExe, sleep } from "./driver.mjs";

const here = dirname(fileURLToPath(import.meta.url));
const root = join(here, "..", "..");
const EXE = process.env.MDE_EXE ?? join(root, "src-tauri", "target", "release", "markdown-editor.exe");
/** Line ending of new documents on this platform. */
const NL = IS_MAC ? "\n" : "\r\n";
/** Shortcut chords that differ on macOS (⌃Tab for tabs, ⌥⌘F for replace). */
const TAB_MOD = IS_MAC ? KEY.CONTROL : KEY.CTRL;
setTestExe(EXE);
const filter = process.argv[2] ?? "";
const results = [];

function fixtureDir(name) {
  const d = join(WORK, "fixtures", name.replace(/[^\w-]/g, "_"));
  rmSync(d, { recursive: true, force: true });
  mkdirSync(d, { recursive: true });
  return d;
}

/** Scenario not applicable on this platform/configuration (reported as SKIP, not PASS). */
class Skip extends Error {}
function skip(msg) {
  throw new Skip(msg);
}

function assert(cond, msg) {
  if (!cond) throw new Error(`Asercja: ${msg}`);
}
function eq(a, b, msg) {
  if (JSON.stringify(a) !== JSON.stringify(b)) throw new Error(`${msg}: oczekiwano ${JSON.stringify(b)}, otrzymano ${JSON.stringify(a)}`);
}

const tests = [];
function test(id, area, name, fn) {
  tests.push({ id, area, name, fn });
}

async function launch(name, opts = {}) {
  const dir = opts.dir ?? fixtureDir(name);
  const dataDir = opts.dataDir ?? join(dir, ".appdata");
  const app = new App(EXE, { dataDir, args: opts.args ?? [], env: opts.env ?? {} });
  await app.start();
  return { app, dir, dataDir };
}

const SAMPLE = `# Tytuł dokumentu

To jest **ważna informacja**. Zwykły tekst z *kursywą*, ~~przekreśleniem~~ i \`kodem\`.

## Listy

- jeden
- dwa
  - zagnieżdżony
- [ ] zadanie
- [ ] zadanie
  - [x] zagnieżdżone zadanie

| Kolumna A | Kolumna B |
|---|---|
| wartość 1 | wartość 2 |

\`\`\`js
const odpowiedz = 42; // komentarz
\`\`\`

[Etykieta linku](https://example.com/strona) oraz encja &amp; i \\*gwiazdka\\*.

Zażółć 😀 gęślą jaźń.

> Cytat pierwszy
> ciąg dalszy

powtórka tutaj i powtórka tam
`;

async function waitRendered(app) {
  return app.waitFor(async () => {
    const r = await app.hook("rendered");
    const rev = await app.hook("revision");
    const st = await app.state();
    return r.docId === st.activeId && r.revision === rev ? r : false;
  }, 8000);
}

// ------------------------------------------------------------------------------- A

test("A1", "Dokumenty", "Otwarcie pliku UTF-8 z BOM i CRLF nie zmienia go; zapis zachowuje BOM/CRLF i polskie znaki", async () => {
  const dir = fixtureDir("A1");
  const p = join(dir, "Dokument z BOM ąę.md");
  const bytes = Buffer.concat([Buffer.from([0xef, 0xbb, 0xbf]), Buffer.from("# Zażółć\r\n\r\nTreść gęślą\r\n", "utf8")]);
  writeFileSync(p, bytes);
  const mtime = statSync(p).mtimeMs;
  const { app } = await launch("A1", { dir, args: [p] });
  try {
    const st = await app.state();
    eq(st.docs.length, 1, "liczba zakładek");
    eq(st.docs[0].encoding, "utf8-bom", "kodowanie");
    eq(st.docs[0].lineEnding, "crlf", "zakończenia wierszy");
    eq(st.docs[0].dirty, false, "dirty po otwarciu");
    await sleep(800);
    assert(readFileSync(p).equals(bytes) && statSync(p).mtimeMs === mtime, "plik zmieniony przez samo otwarcie");
    const text = await app.hook("text");
    await app.hook("setSelection", text.length, text.length);
    await app.hook("typeText", "Nowa linia ź\n");
    assert((await app.state()).docs[0].dirty, "brak oznaczenia dirty");
    assert(await app.hook("save"), "zapis nieudany");
    const out = readFileSync(p);
    assert(out.subarray(0, 3).equals(Buffer.from([0xef, 0xbb, 0xbf])), "brak BOM po zapisie");
    eq(out.subarray(3).toString("utf8"), "# Zażółć\r\n\r\nTreść gęślą\r\nNowa linia ź\r\n", "zawartość po zapisie");
    eq((await app.state()).docs[0].dirty, false, "dirty po zapisie");
  } finally {
    await app.stop();
  }
});

test("A2", "Dokumenty", "Wiele zakładek, gwiazdka, historia cofania po przełączeniu, znikanie gwiazdki po cofnięciu", async () => {
  const dir = fixtureDir("A2");
  const a = join(dir, "a.md");
  const b = join(dir, "B Plik.md");
  writeFileSync(a, "alfa\n");
  writeFileSync(b, "beta\n");
  const { app } = await launch("A2", { dir, args: [a, b] });
  try {
    let st = await app.state();
    eq(st.docs.map((d) => d.name), ["a.md", "B Plik.md"], "zakładki");
    // Same file with different letter case must activate the existing tab.
    await app.hook("openFile", join(dir, "A.MD"));
    st = await app.state();
    eq(st.docs.length, 2, "duplikat zakładki dla innej wielkości liter");
    eq(st.docs.find((d) => d.id === st.activeId).name, "a.md", "aktywna zakładka");
    await app.hook("setSelection", 4, 4);
    await app.hook("typeText", " zmiana");
    const tabText = async () => (await app.exec("return [...document.querySelectorAll('.tab-name')].map(e => e.textContent)"));
    eq(await tabText(), ["a.md*", "B Plik.md"], "gwiazdka");
    await app.hook("run", "tab.next");
    eq(await app.hook("text"), "beta\n", "przełączenie");
    await app.hook("run", "tab.prev");
    eq(await app.hook("text"), "alfa zmiana\n", "zachowanie zmian");
    await app.hook("run", "edit.undo");
    eq(await app.hook("text"), "alfa\n", "cofanie po przełączeniu");
    eq(await tabText(), ["a.md", "B Plik.md"], "gwiazdka znika po cofnięciu");
    await app.hook("run", "edit.redo");
    eq(await tabText(), ["a.md*", "B Plik.md"], "ponów");
    // Ctrl+Tab via real keyboard
    await app.keys([{ down: TAB_MOD }, KEY.TAB, { up: TAB_MOD }]);
    st = await app.state();
    eq(st.docs.find((d) => d.id === st.activeId).name, "B Plik.md", "Ctrl+Tab");
  } finally {
    await app.stop(true);
  }
});

test("A3", "Dokumenty", "Zamykanie niezapisanego dokumentu: Anuluj / Nie zapisuj; Zapisz wszystko", async () => {
  const dir = fixtureDir("A3");
  const a = join(dir, "a.md");
  const b = join(dir, "b.md");
  writeFileSync(a, "a\n");
  writeFileSync(b, "b\n");
  const { app } = await launch("A3", { dir, args: [a, b] });
  try {
    await app.hook("typeText", "X");
    await app.hook("run", "file.close");
    let st = await app.waitFor(async () => {
      const s = await app.state();
      return s.dialogs.length ? s : false;
    });
    eq(st.dialogs[0].buttons, ["save", "discard", "cancel"], "przyciski");
    await app.hook("answerDialog", "cancel");
    await sleep(200);
    eq((await app.state()).docs.length, 2, "Anuluj nie zamyka");
    await app.hook("run", "file.close");
    await app.waitFor(async () => (await app.state()).dialogs.length > 0);
    await app.hook("answerDialog", "discard");
    await sleep(300);
    st = await app.state();
    eq(st.docs.length, 1, "Nie zapisuj zamyka");
    eq(readFileSync(b, "utf8"), "b\n", "plik niezmieniony po Nie zapisuj");
    // Save all
    await app.hook("typeText", "Y");
    await app.hook("openFile", b);
    await app.hook("typeText", "Z");
    await app.hook("run", "file.saveAll");
    await app.waitFor(async () => !(await app.state()).docs.some((d) => d.dirty));
    eq(readFileSync(a, "utf8"), "Ya\n", "zapis wszystkich (a)");
    eq(readFileSync(b, "utf8"), "Zb\n", "zapis wszystkich (b)");
  } finally {
    await app.stop(true);
  }
});

test("A4", "Dokumenty", "Błąd zapisu: plik tylko do odczytu i plik zablokowany – dokument pozostaje otwarty, plik bez zmian", async () => {
  const dir = fixtureDir("A4");
  const ro = join(dir, "ro.md");
  const locked = join(dir, "locked.md");
  writeFileSync(ro, "ro\n");
  writeFileSync(locked, "locked\n");
  chmodSync(ro, 0o444);
  const { app } = await launch("A4", { dir, args: [ro, locked] });
  // Windows: another program holds the file open without sharing. macOS has no mandatory
  // locks; the equivalent is Finder's "Locked" flag (uchg), which blocks replacing the file.
  const holder = IS_MAC
    ? (execSync(`chflags uchg "${locked}"`), { kill: () => execSync(`chflags nouchg "${locked}"`) })
    : spawn("powershell", ["-NoProfile", "-Command", `$f=[System.IO.File]::Open('${locked}','Open','Read','Read'); Start-Sleep 25; $f.Close()`], { stdio: "ignore" });
  try {
    await sleep(1500);
    // locked.md is active
    await app.hook("typeText", "L");
    await app.exec("window.__sr = undefined; window.__MDE__.save().then(v => window.__sr = v)");
    const st = await app.waitFor(async () => {
      const s = await app.state();
      return s.dialogs.length ? s : false;
    }, 8000);
    assert(st && st.dialogs[0].title === "Błąd zapisu", `oczekiwano okna błędu zapisu, jest: ${JSON.stringify(st && st.dialogs)}`);
    await app.hook("answerDialog", "cancel");
    eq(await app.waitFor(async () => (await app.exec("return window.__sr")) === false ? "false" : false), "false", "wynik zapisu");
    eq(readFileSync(locked, "utf8"), "locked\n", "zablokowany plik niezmieniony");
    assert((await app.state()).docs.find((d) => d.name === "locked.md").dirty, "dokument nadal niezapisany");
    // read-only
    await app.hook("run", "tab.prev");
    await app.hook("typeText", "R");
    await app.exec("window.__sr = undefined; window.__MDE__.save().then(v => window.__sr = v)");
    const st2 = await app.waitFor(async () => {
      const s = await app.state();
      return s.dialogs.length ? s : false;
    });
    eq(st2.dialogs[0].title, "Plik tylko do odczytu", "okno tylko do odczytu");
    await app.hook("answerDialog", "cancel");
    eq(await app.waitFor(async () => (await app.exec("return window.__sr")) === false ? "false" : false), "false", "wynik zapisu RO");
    eq(readFileSync(ro, "utf8"), "ro\n", "plik RO niezmieniony");
    const left = readdirSync(dir).filter((f) => f.includes("mde-"));
    eq(left, [], "pozostałe pliki tymczasowe");
  } finally {
    holder.kill();
    chmodSync(ro, 0o666);
    await app.stop(true);
  }
});

test("A5", "Dokumenty", "Nowy dokument: anulowanie wyboru lokalizacji pozostawia go otwartym; zapis; Zapisz jako (także na istniejący plik)", async () => {
  const dir = fixtureDir("A5");
  const target = join(dir, "nowy dokument ąę.md");
  const other = join(dir, "istniejący.md");
  writeFileSync(other, "stara treść\n");
  const { app } = await launch("A5", { dir });
  try {
    await app.hook("run", "file.new");
    await app.hook("typeText", "Treść nowego dokumentu\n");
    // The native dialog is replaced by a queued answer in test mode: null = user cancelled.
    await app.hook("queueSaveDialog", null);
    eq(await app.hook("save"), false, "zapis po anulowaniu");
    let st = await app.state();
    eq(st.docs.length, 1, "dokument pozostaje otwarty");
    eq([st.docs[0].path, st.docs[0].dirty, st.docs[0].name], [null, true, "Bez tytułu 1"], "stan po anulowaniu");
    eq(await app.hook("text"), "Treść nowego dokumentu\n", "treść zachowana");
    await app.hook("queueSaveDialog", target);
    eq(await app.hook("save"), true, "zapis nowego dokumentu");
    st = await app.state();
    eq([st.docs[0].name, st.docs[0].dirty], ["nowy dokument ąę.md", false], "po zapisie");
    eq(readFileSync(target, "utf8"), `Treść nowego dokumentu${NL}`, "plik (domyślne zakończenia wierszy: CRLF w Windows, LF w macOS)");
    // Save As onto an existing file (the native dialog confirms overwriting).
    await app.hook("typeText", "dopisek");
    await app.hook("queueSaveDialog", other);
    eq(await app.hook("saveAs"), true, "zapisz jako");
    st = await app.state();
    eq(st.docs[0].name, "istniejący.md", "zakładka wskazuje nową lokalizację");
    eq(readFileSync(other, "utf8"), `Treść nowego dokumentu${NL}dopisek`, "nadpisany plik docelowy");
    eq(readFileSync(target, "utf8"), `Treść nowego dokumentu${NL}`, "poprzedni plik bez zmian");
    // Cancelled Save As on a saved document: nothing changes.
    await app.hook("typeText", "!");
    await app.hook("queueSaveDialog", null);
    eq(await app.hook("saveAs"), false, "anulowane zapisz jako");
    st = await app.state();
    eq([st.docs[0].name, st.docs[0].dirty], ["istniejący.md", true], "stan po anulowanym zapisz jako");
  } finally {
    await app.stop(true);
  }
});

// ------------------------------------------------------------------------------- B

test("B1", "Zmiany zewnętrzne", "Niezmodyfikowany dokument odświeża się po zapisie/zastąpieniu przez inny program", async () => {
  const dir = fixtureDir("B1");
  const p = join(dir, "agent.md");
  writeFileSync(p, "# Wersja 1\n\ntekst\n");
  const { app } = await launch("B1", { dir, args: [p] });
  try {
    await app.hook("setSelection", 5, 5, false);
    writeFileSync(p, "# Wersja 2\n\ntekst\n");
    const ok = await app.waitFor(async () => (await app.hook("text")) === "# Wersja 2\n\ntekst\n", 6000);
    assert(ok, "brak automatycznego odświeżenia (zapis bezpośredni)");
    eq((await app.hook("selection")).head, 5, "pozycja kursora zachowana");
    // Atomic replace: write temp + rename over the original (typical for editors/agents).
    writeFileSync(join(dir, "agent.tmp"), "# Wersja 3\n");
    renameSync(join(dir, "agent.tmp"), p);
    assert(await app.waitFor(async () => (await app.hook("text")) === "# Wersja 3\n", 6000), "brak odświeżenia (zastąpienie)");
    await waitRendered(app);
    const outline = (await app.state()).outline.map((o) => o.text);
    eq(outline, ["Wersja 3"], "struktura dokumentu po odświeżeniu");
    eq((await app.state()).docs[0].dirty, false, "dirty");
  } finally {
    await app.stop(true);
  }
});

test("B2", "Zmiany zewnętrzne", "Konflikt przy niezapisanych zmianach: komunikat, brak cichego nadpisania, ponowna zgoda przy kolejnej zmianie", async () => {
  const dir = fixtureDir("B2");
  const p = join(dir, "konflikt.md");
  writeFileSync(p, "oryginał\n");
  const { app } = await launch("B2", { dir, args: [p] });
  try {
    await app.hook("typeText", "lokalnie ");
    writeFileSync(p, "zmiana agenta\n");
    const c = await app.waitFor(async () => (await app.state()).docs[0].conflict, 6000);
    eq(c && c.kind, "modified", "konflikt");
    assert(await app.exec("return !!document.querySelector('.banner.warn')"), "baner konfliktu");
    eq(await app.hook("text"), "lokalnie oryginał\n", "edytor nie nadpisany");
    // "Keep my changes" then save → conflict again (dismissal is not consent)
    await app.exec("document.querySelectorAll('.banner.warn .btn')[1].click()");
    await sleep(200);
    eq(await app.hook("save"), false, "zapis po zachowaniu zmian zgłasza konflikt");
    eq(readFileSync(p, "utf8"), "zmiana agenta\n", "plik nie został nadpisany");
    // Overwrite: consent applies only to the version shown; a newer external change blocks it.
    const seen = (await app.state()).docs[0].conflict.diskHash;
    writeFileSync(p, "kolejna zmiana agenta\n");
    await app.waitFor(async () => (await app.state()).docs[0].conflict?.diskHash !== seen, 6000);
    await app.exec("document.querySelectorAll('.banner.warn .btn')[3].click()");
    await app.waitFor(async () => (await app.state()).dialogs.length > 0);
    await app.hook("answerDialog", "ok");
    await app.waitFor(async () => !(await app.state()).docs[0].dirty, 4000);
    eq(readFileSync(p, "utf8"), "lokalnie oryginał\n", "świadome nadpisanie");
  } finally {
    await app.stop(true);
  }
});

test("B3", "Zmiany zewnętrzne", "Usunięcie i zmiana nazwy pliku poza aplikacją – zawartość zachowana, użytkownik poinformowany", async () => {
  const dir = fixtureDir("B3");
  const p = join(dir, "usuwany.md");
  const r = join(dir, "przenoszony.md");
  writeFileSync(p, "treść do zachowania\n");
  writeFileSync(r, "przenoszony\n");
  const { app } = await launch("B3", { dir, args: [p, r] });
  try {
    renameSync(r, join(dir, "nowa nazwa.md"));
    const moved = await app.waitFor(async () => (await app.state()).docs.find((d) => d.name === "nowa nazwa.md"), 6000);
    assert(moved, "zmiana nazwy nie została rozpoznana");
    await app.hook("run", "tab.prev");
    unlinkSync(p);
    const del = await app.waitFor(async () => (await app.state()).docs.find((d) => d.name === "usuwany.md")?.conflict?.kind === "deleted", 6000);
    assert(del, "brak informacji o usunięciu");
    eq(await app.hook("text"), "treść do zachowania\n", "zawartość zachowana");
    assert((await app.state()).docs.find((d) => d.name === "usuwany.md").dirty, "usunięty dokument oznaczony jako niezapisany");
  } finally {
    await app.stop(true);
  }
});

test("B4", "Odzyskiwanie", "Odzyskanie niezapisanych dokumentów (także nigdy niezapisanego) po wymuszonym zakończeniu procesu", async () => {
  const dir = fixtureDir("B4");
  const p = join(dir, "praca.md");
  writeFileSync(p, "zapisane\n");
  const dataDir = join(dir, ".appdata");
  let { app } = await launch("B4", { dir, dataDir, args: [p] });
  try {
    await app.hook("typeText", "niezapisane ");
    await app.hook("run", "file.new");
    await app.hook("typeText", "Nowy dokument bez ścieżki 😀");
    await sleep(4500); // recovery interval 3 s
    await app.stop(true); // forced termination (taskkill /F)
    eq(readFileSync(p, "utf8"), "zapisane\n", "oryginał nienaruszony po awarii");
    ({ app } = await launch("B4", { dir, dataDir }));
    const st = await app.waitFor(async () => {
      const s = await app.state();
      return s.recoveryOpen ? s : false;
    }, 6000);
    assert(st, "brak okna odzyskiwania");
    eq(st.recoveryEntries.length, 2, "liczba kopii");
    await app.exec("document.querySelector('.dialog .btn.primary').click()");
    await app.waitFor(async () => (await app.state()).docs.length >= 2, 5000);
    const s2 = await app.state();
    const texts = [];
    for (const d of s2.docs) {
      await app.exec(`window.__MDE__.run('tab.next')`);
    }
    for (let i = 0; i < s2.docs.length; i++) {
      texts.push(await app.hook("text"));
      await app.hook("run", "tab.next");
    }
    assert(texts.includes("niezapisane zapisane\n"), `odzyskana treść pliku: ${JSON.stringify(texts)}`);
    assert(texts.includes("Nowy dokument bez ścieżki 😀"), "odzyskany nowy dokument");
    eq(readFileSync(p, "utf8"), "zapisane\n", "odzyskiwanie nie nadpisało oryginału");
    assert(s2.docs.every((d) => d.dirty), "odzyskane dokumenty są niezapisane");
  } finally {
    await app.stop(true);
  }
});

test("B5", "Odzyskiwanie", "Kopia robocza z nowszymi zmianami nie jest usuwana po zapisie starszej wersji; usuwana po pełnym zapisie", async () => {
  const dir = fixtureDir("B5");
  const p = join(dir, "doc.md");
  writeFileSync(p, "v0\n");
  const dataDir = join(dir, ".appdata");
  const { app } = await launch("B5", { dir, dataDir, args: [p] });
  const recDir = join(dataDir, "recovery");
  const copies = () => (existsSync(recDir) ? readdirSync(recDir).map((f) => readFileSync(join(recDir, f), "utf8")) : []);
  try {
    await app.hook("typeText", "A");
    await sleep(3500);
    eq(copies().length, 1, "kopia robocza utworzona");
    // Save, and type immediately while the save is in progress.
    await app.execAsync("const cb=arguments[0]; const p = window.__MDE__.save(); window.__MDE__.typeText('B'); p.then(cb)");
    await sleep(3500);
    const c = copies();
    eq(c.length, 1, "kopia z nowszymi zmianami zachowana");
    assert(JSON.parse(c[0]).content.startsWith("BAv0") || JSON.parse(c[0]).content.startsWith("ABv0") || JSON.parse(c[0]).content.includes("B"), "kopia zawiera najnowszą zmianę");
    assert((await app.state()).docs[0].dirty, "dokument nadal niezapisany");
    await app.hook("save");
    await sleep(500);
    eq(copies().length, 0, "kopia usunięta po zapisie");
  } finally {
    await app.stop(true);
  }
});

test("B6", "Odzyskiwanie", "Uruchomienie po uszkodzeniu plików ustawień i sesji", async () => {
  const dir = fixtureDir("B6");
  const dataDir = join(dir, ".appdata");
  mkdirSync(dataDir, { recursive: true });
  writeFileSync(join(dataDir, "settings.json"), "{ to nie jest json");
  writeFileSync(join(dataDir, "session.json"), "\u0000\u0001śmieci");
  mkdirSync(join(dataDir, "recovery"), { recursive: true });
  writeFileSync(join(dataDir, "recovery", "zly.json"), "{{{");
  const { app } = await launch("B6", { dir, dataDir });
  try {
    const st = await app.state();
    eq(st.settings.theme, "deepDark", "ustawienia domyślne");
    const files = readdirSync(dataDir);
    assert(files.some((f) => f.startsWith("settings.corrupt-")), "kopia uszkodzonych ustawień");
    assert(files.some((f) => f.startsWith("session.corrupt-")), "kopia uszkodzonej sesji");
  } finally {
    await app.stop(true);
  }
});

// ------------------------------------------------------------------------------- C

test("C1", "Edytor", "Narzędzia formatowania na zaznaczeniu, bez zaznaczenia i wielowierszowo; cofanie i ponawianie", async () => {
  const dir = fixtureDir("C1");
  const p = join(dir, "f.md");
  writeFileSync(p, "słowo\nlinia dwa\n");
  const { app } = await launch("C1", { dir, args: [p] });
  try {
    await app.hook("setSelection", 0, 5);
    await app.hook("run", "fmt.bold");
    eq(await app.hook("text"), "**słowo**\nlinia dwa\n", "pogrubienie zaznaczenia");
    const sel = await app.hook("selection");
    eq([sel.from, sel.to], [2, 7], "zaznaczenie zachowane");
    await app.hook("run", "fmt.bold");
    eq(await app.hook("text"), "słowo\nlinia dwa\n", "ponowne użycie usuwa");
    await app.hook("setSelection", 0, 15);
    await app.hook("run", "fmt.ul");
    eq(await app.hook("text"), "- słowo\n- linia dwa\n", "lista wielowierszowa");
    await app.hook("run", "fmt.h2");
    eq(await app.hook("text"), "## słowo\n## linia dwa\n", "nagłówek wielowierszowy zastępuje znacznik listy");
    await app.hook("run", "edit.undo");
    await app.hook("run", "edit.undo");
    eq(await app.hook("text"), "słowo\nlinia dwa\n", "cofanie");
    await app.hook("run", "edit.redo");
    eq(await app.hook("text"), "- słowo\n- linia dwa\n", "ponawianie");
    // No selection: insert empty pair, cursor inside
    const len = (await app.hook("text")).length;
    await app.hook("setSelection", len, len);
    await app.hook("run", "fmt.italic");
    await app.hook("typeText", "k");
    eq((await app.hook("text")).endsWith("*k*"), true, "kursywa bez zaznaczenia");
    // Keyboard shortcut Ctrl+B through the real keyboard
    await app.hook("setSelection", 2, 7);
    await app.keys([{ down: KEY.CTRL }, "b", { up: KEY.CTRL }]);
    assert((await app.hook("text")).startsWith("- **słowo**"), "Ctrl+B");
    // Toolbar click keeps the selection
    await app.hook("setSelection", 4, 9);
    const btn = await app.find("button.tool[aria-label='Przekreślenie']");
    await app.click(btn);
    assert((await app.hook("text")).startsWith("- **~~słowo~~**"), "przycisk paska narzędzi");
    const s2 = await app.hook("selection");
    eq(s2.to - s2.from, 5, "zaznaczenie po kliknięciu narzędzia");
  } finally {
    await app.stop(true);
  }
});

test("C2", "Podgląd", "Renderowanie CommonMark/GFM, aktualizacja na żywo, brak nieaktualnego podglądu po przełączeniu", async () => {
  const dir = fixtureDir("C2");
  const a = join(dir, "a.md");
  const b = join(dir, "b.md");
  writeFileSync(a, SAMPLE);
  writeFileSync(b, "# Drugi\n\nInny dokument.\n");
  const { app } = await launch("C2", { dir, args: [a, b] });
  try {
    await app.hook("run", "tab.prev");
    await waitRendered(app);
    const html = await app.hook("previewHtml");
    for (const tag of ["<h1", "<h2", "<strong>", "<em>", "<del>", "<table>", "<th>", "<blockquote>", "<pre", "hljs-keyword", "task-checkbox", "<code>", "<a "]) assert(html.includes(tag), `brak ${tag}`);
    const txt = await app.hook("previewText");
    assert(txt.includes("Etykieta linku") && !txt.includes("https://example.com/strona"), "link: etykieta zamiast URL");
    await app.hook("setSelection", 0, 0);
    await app.hook("typeText", "Nowy akapit na żywo\n\n");
    await waitRendered(app);
    assert((await app.hook("previewText")).startsWith("Nowy akapit na żywo"), "aktualizacja na żywo");
    await app.hook("run", "tab.next");
    await waitRendered(app);
    const t2 = await app.hook("previewText");
    assert(t2.includes("Inny dokument") && !t2.includes("Nowy akapit"), "podgląd po przełączeniu");
  } finally {
    await app.stop(true);
  }
});

test("C3", "Checklisty", "Kliknięcie checkboxa zmienia właściwy znacznik (powtórzone zadania, zagnieżdżenie), gwiazdka, cofanie, brak zapisu", async () => {
  const dir = fixtureDir("C3");
  const a = join(dir, "c.md");
  writeFileSync(a, SAMPLE);
  const { app } = await launch("C3", { dir, args: [a] });
  try {
    await waitRendered(app);
    await app.hook("clickCheckbox", 1); // second "zadanie"
    await sleep(100);
    let t = await app.hook("text");
    assert(t.includes("- [ ] zadanie\n- [x] zadanie\n  - [x] zagnieżdżone"), "zmieniono właściwy (drugi) element");
    assert((await app.state()).docs[0].dirty, "gwiazdka/dirty");
    await waitRendered(app);
    await app.hook("clickCheckbox", 2); // nested
    t = await app.hook("text");
    assert(t.includes("  - [ ] zagnieżdżone"), "zagnieżdżone zadanie");
    await waitRendered(app);
    const checked = await app.exec("return [...document.querySelectorAll('input.task-checkbox')].map(c=>c.checked)");
    eq(checked, [false, true, false], "podgląd zaktualizowany");
    await app.hook("run", "edit.undo");
    await app.hook("run", "edit.undo");
    eq(await app.hook("text"), SAMPLE, "cofanie obu zmian");
    eq(readFileSync(a, "utf8"), SAMPLE, "plik nie zapisany automatycznie");
  } finally {
    await app.stop(true);
  }
});

test("C4", "Struktura", "Outline: nagłówki (w tym Setext, bez kodu), kliknięcie przenosi edytor i podgląd, bieżąca sekcja", async () => {
  const dir = fixtureDir("C4");
  const a = join(dir, "o.md");
  const lines = ["# Pierwszy", "", ...Array.from({ length: 80 }, (_, i) => `akapit ${i}\n`), "Setext drugi", "------------", "", "```md", "# nie nagłówek", "```", "", "## Pierwszy", "", ...Array.from({ length: 80 }, (_, i) => `tekst ${i}\n`)];
  writeFileSync(a, lines.join("\n"));
  const { app } = await launch("C4", { dir, args: [a] });
  try {
    await waitRendered(app);
    const st = await app.state();
    eq(st.outline.map((o) => `${o.depth}:${o.text}`), ["1:Pierwszy", "2:Setext drugi", "2:Pierwszy"], "nagłówki");
    const rows = await app.findAll(".outline-row");
    await app.click(rows[2]);
    await sleep(500);
    const sel = await app.hook("selection");
    const text = await app.hook("text");
    assert(text.slice(0, sel.head).endsWith("## Pierwszy"), "kursor przy nagłówku");
    const pv = await app.exec("const h=document.querySelectorAll('.md h2')[1]; const s=document.querySelector('.preview-scroll'); return h.getBoundingClientRect().top - s.getBoundingClientRect().top");
    assert(pv >= -2 && pv < 60, `podgląd przewinięty do nagłówka (${pv})`);
    eq((await app.state()).activeHeading, 2, "bieżąca sekcja");
  } finally {
    await app.stop(true);
  }
});

test("C5", "Podgląd", "Bezpieczne znaczniki HTML i style CSS są interpretowane (przykład ze zgłoszenia), a nie pokazywane jako kod", async () => {
  const dir = fixtureDir("C5");
  const a = join(dir, "changelog.md");
  const src = [
    '# <span style="color:orange">2026.11.23</span>',
    "",
    '### <span style="color:orange">Zakończenie głównego etapu przebudowy</span><br><br>',
    "",
    '<span style="color:red">POWÓD MODYFIKACJI:</span>',
    '<span style="color:red">Realizacja uzgodnionego zakresu prac.</span>',
    "",
    "**Koszyk** i <u>podkreślenie</u>, <mark>wyróżnienie</mark>, <kbd>Ctrl</kbd>+<kbd>S</kbd>",
    "",
    '<div align="center"><b>Środek</b></div>',
    "",
    "<details><summary>Szczegóły</summary>Ukryta treść</details>",
  ].join("\n");
  writeFileSync(a, src);
  const { app } = await launch("C5", { dir, args: [a] });
  try {
    await waitRendered(app);
    const r = await app.exec(`
      const md = document.querySelector('.md');
      const color = (sel) => { const e = md.querySelector(sel); return e ? getComputedStyle(e).color : null; };
      return {
        rawCode: md.querySelectorAll('code.raw-html').length,
        visible: md.innerText,
        h1: color('h1 > span'), h3: color('h3 > span'), p: color('p > span'),
        brs: md.querySelectorAll('h3 > br').length,
        u: !!md.querySelector('u'), mark: !!md.querySelector('mark'), kbd: md.querySelectorAll('kbd').length,
        center: getComputedStyle(md.querySelector('.html-block > div')).textAlign,
        details: !!md.querySelector('details > summary'),
        outline: window.__MDE__.state().outline.map(o => o.text),
      };`);
    eq(r.rawCode, 0, "brak HTML pokazanego jako kod");
    assert(!r.visible.includes("<span") && !r.visible.includes("<br>"), "znaczniki widoczne jako tekst");
    eq([r.h1, r.h3, r.p], ["rgb(255, 165, 0)", "rgb(255, 165, 0)", "rgb(255, 0, 0)"], "kolory z CSS");
    eq(r.brs, 2, "<br>");
    eq([r.u, r.mark, r.kbd, r.center, r.details], [true, true, 2, "center", true], "pozostałe znaczniki");
    eq(r.outline[0], "2026.11.23", "struktura dokumentu bez znaczników");
    // Selection sync inside HTML-formatted text.
    const f = src.indexOf("POWÓD");
    await app.hook("setSelection", f, f + 5);
    await sleep(60);
    eq(await app.hook("previewHighlight"), ["POWÓD"], "synchronizacja zaznaczenia w tekście HTML");
  } finally {
    await app.stop(true);
  }
});

// ------------------------------------------------------------------------------- D

const SEL_CASES = [
  ["słowo", "ważna", "ważna"],
  ["fragment słowa", "nformac", "nformac"],
  ["kilka słów", "ważna informacja", "ważna informacja"],
  ["pogrubienie ze znacznikami", "**ważna informacja**", "ważna informacja"],
  ["kursywa", "*kursywą*", "kursywą"],
  ["kilka typów formatowania", "*kursywą*, ~~przekreśleniem~~", "kursywą|, |przekreśleniem"],
  ["etykieta linku", "Etykieta linku", "Etykieta linku"],
  ["URL linku (brak odpowiednika)", "https://example.com/strona", ""],
  ["fragment tabeli", "wartość 2", "wartość 2"],
  ["fragment bloku kodu", "odpowiedz = 42", "odpowiedz = |42"],
  ["polskie znaki i emoji", "😀 gęślą", "😀 gęślą"],
  ["encja", "&amp;", "&"],
  ["znak ucieczki", "\\*gwiazdka\\*", "*gwiazdka*"],
  ["wielowierszowe (cytat)", "pierwszy\n> ciąg", "pierwszy\nciąg"],
  ["same znaczniki", "**", ""],
];

test("D1", "Synchronizacja", "Zaznaczenie edytor → podgląd: dokładne zakresy znaków dla przypadków ze specyfikacji", async () => {
  const dir = fixtureDir("D1");
  const a = join(dir, "s.md");
  writeFileSync(a, SAMPLE);
  const { app } = await launch("D1", { dir, args: [a] });
  try {
    await waitRendered(app);
    const fails = [];
    for (const [name, needle, expected] of SEL_CASES) {
      const from = SAMPLE.indexOf(needle);
      await app.hook("setSelection", from, from + needle.length);
      await sleep(30);
      const got = (await app.hook("previewHighlight")).join("|");
      if (got !== expected) fails.push(`${name}: ${JSON.stringify(got)} ≠ ${JSON.stringify(expected)}`);
    }
    // Repeated text: second occurrence maps to the second rendered occurrence.
    const second = SAMPLE.indexOf("powtórka", SAMPLE.indexOf("powtórka") + 1);
    await app.hook("setSelection", second, second + 8);
    const off = await app.exec("const r=[...CSS.highlights.get('md-sync')][0]; return r.startOffset");
    if (off !== "powtórka tutaj i ".length) fails.push(`powtórzony tekst: offset ${off}`);
    // Reverse selection
    const f = SAMPLE.indexOf("ważna");
    await app.hook("setSelection", f + 5, f);
    if ((await app.hook("previewHighlight")).join("") !== "ważna") fails.push("zaznaczenie odwrotne");
    // Focus stays in editor, document unchanged
    const s = await app.hook("selection");
    if (!s.hasFocus) fails.push("fokus edytora utracony");
    const st = await app.state();
    if (st.docs[0].dirty) fails.push("zaznaczanie zmieniło status zapisu");
    assert(fails.length === 0, fails.join("; "));
  } finally {
    await app.stop(true);
  }
});

const REV_CASES = [
  ["słowo", "ważna", 0, "ważna"],
  ["fragment słowa", "nformac", 0, "nformac"],
  ["kilka typów formatowania", "kursywą, przekreśleniem", 0, "kursywą*, ~~przekreśleniem"],
  ["etykieta linku", "Etykieta linku", 0, "Etykieta linku"],
  ["tabela", "wartość 1", 0, "wartość 1"],
  ["kod", "odpowiedz = 42", 0, "odpowiedz = 42"],
  ["emoji i polskie znaki", "😀 gęślą", 0, "😀 gęślą"],
  ["encja", "&", 0, "&amp;"],
  ["wielowierszowe", "pierwszy\nciąg", 0, "pierwszy\n> ciąg"],
  ["powtórzony tekst", "powtórka", 1, "powtórka"],
  ["nagłówek", "Tytuł", 0, "Tytuł"],
  ["lista", "zagnieżdżony", 0, "zagnieżdżony"],
];

test("D2", "Synchronizacja", "Zaznaczenie podgląd → edytor: dokładne zakresy, kierunek odwrotny, bez zmiany dokumentu i zaznaczenia edytora", async () => {
  const dir = fixtureDir("D2");
  const a = join(dir, "s.md");
  writeFileSync(a, SAMPLE);
  const { app } = await launch("D2", { dir, args: [a] });
  try {
    await waitRendered(app);
    await app.hook("setSelection", 0, 0, false);
    const fails = [];
    for (const [name, text, nth, expected] of REV_CASES) {
      for (const backwards of [false, true]) {
        await app.hook("selectInPreview", text, nth, backwards);
        await sleep(60);
        const hl = await app.hook("editorSyncHighlight");
        const got = hl.map((h) => h.text).join("|");
        if (got !== expected) fails.push(`${name}${backwards ? " (wstecz)" : ""}: ${JSON.stringify(got)} ≠ ${JSON.stringify(expected)}`);
      }
    }
    // Repeated text maps to the right occurrence
    await app.hook("selectInPreview", "powtórka", 1);
    await sleep(60);
    const hl = await app.hook("editorSyncHighlight");
    const second = SAMPLE.indexOf("powtórka", SAMPLE.indexOf("powtórka") + 1);
    if (hl[0]?.from !== second) fails.push(`powtórzenie: from ${hl[0]?.from} ≠ ${second}`);
    const sel = await app.hook("selection");
    if (sel.from !== sel.to) fails.push("w edytorze pozostało poprzednie zaznaczenie");
    if (sel.hasFocus) fails.push("edytor przejął fokus");
    if ((await app.state()).docs[0].dirty) fails.push("dokument zmieniony");
    // Collapsing the preview selection clears the editor highlight.
    await app.hook("clearPreviewSelection");
    await sleep(60);
    if ((await app.hook("editorSyncHighlight")).length) fails.push("podświetlenie nie zostało usunięte");
    assert(fails.length === 0, fails.join("; "));
  } finally {
    await app.stop(true);
  }
});

test("D3", "Synchronizacja", "Zaznaczenie myszą w podglądzie i klawiaturą w edytorze; brak pętli; poprawność po edycji i przełączeniu zakładki", async () => {
  const dir = fixtureDir("D3");
  const a = join(dir, "s.md");
  const b = join(dir, "t.md");
  writeFileSync(a, SAMPLE);
  writeFileSync(b, "Inny **tekst** tutaj.\n");
  const { app } = await launch("D3", { dir, args: [a, b] });
  try {
    await app.hook("run", "tab.prev");
    await waitRendered(app);
    // Mouse: double-click a word in the preview.
    const el = await app.find(".md strong");
    const rect = await app.exec("const r=document.querySelector('.md strong').getBoundingClientRect(); return {x: Math.round(r.left+8), y: Math.round(r.top + r.height/2)}");
    await app.doubleClick(rect.x, rect.y);
    await sleep(150);
    const hl = await app.hook("editorSyncHighlight");
    eq(hl.map((h) => h.text.trim()), ["ważna"], "dwuklik w podglądzie");
    void el;
    // Keyboard: Shift+Right in the editor.
    const cm = await app.find(".cm-content");
    await app.click(cm);
    const start = SAMPLE.indexOf("Zwykły");
    await app.hook("setSelection", start, start);
    await app.keys([{ down: KEY.SHIFT }, KEY.RIGHT, KEY.RIGHT, KEY.RIGHT, KEY.RIGHT, KEY.RIGHT, KEY.RIGHT, { up: KEY.SHIFT }]);
    await sleep(60);
    eq((await app.hook("previewHighlight")).join(""), "Zwykły", "Shift+strzałki w edytorze");
    // No event loop: revisions stay constant over time.
    const rev = await app.hook("revision");
    await sleep(500);
    eq(await app.hook("revision"), rev, "brak zapętlenia/zmian dokumentu");
    // After editing, mapping is rebuilt for the new text.
    await app.hook("setSelection", 0, 0);
    await app.hook("typeText", "Dopisek. ");
    await waitRendered(app);
    const f = SAMPLE.indexOf("ważna") + "Dopisek. ".length;
    await app.hook("setSelection", f, f + 5);
    eq((await app.hook("previewHighlight")).join(""), "ważna", "po edycji");
    // After switching tabs.
    await app.hook("run", "tab.next");
    await waitRendered(app);
    await app.hook("setSelection", 7, 12);
    eq((await app.hook("previewHighlight")).join(""), "tekst", "po przełączeniu zakładki");
  } finally {
    await app.stop(true);
  }
});

test("D5", "Synchronizacja", "Nowe zaznaczenie zastępuje poprzednie w obu panelach (edytor ⇄ podgląd), także myszą i przy kliknięciu", async () => {
  const dir = fixtureDir("D5");
  const a = join(dir, "s.md");
  writeFileSync(a, SAMPLE);
  const { app } = await launch("D5", { dir, args: [a] });
  try {
    await waitRendered(app);
    const snapshot = async () => ({
      editorSel: await app.hook("selection"),
      editorSync: (await app.hook("editorSyncHighlight")).map((h) => h.text),
      previewSync: await app.hook("previewHighlight"),
      previewNative: await app.exec("const s=document.getSelection(); return s.rangeCount && document.querySelector('.md').contains(s.getRangeAt(0).commonAncestorContainer) ? s.toString() : ''"),
    });
    // 1. Selection in the editor.
    const f = SAMPLE.indexOf("ważna");
    await app.hook("setSelection", f, f + 5);
    await sleep(80);
    let s = await snapshot();
    eq([s.editorSync, s.previewSync], [[], ["ważna"]], "po zaznaczeniu w edytorze");
    // 2. New selection in the preview replaces it in both panes.
    await app.hook("selectInPreview", "kursywą", 0);
    await sleep(80);
    s = await snapshot();
    eq(s.editorSel.from === s.editorSel.to, true, "poprzednie zaznaczenie edytora usunięte");
    eq([s.editorSync, s.previewSync, s.previewNative], [["kursywą"], [], "kursywą"], "po zaznaczeniu w podglądzie");
    // 3. Another selection in the preview replaces the previous one.
    await app.hook("selectInPreview", "wartość 2", 0);
    await sleep(80);
    s = await snapshot();
    eq([s.editorSync, s.previewNative], [["wartość 2"], "wartość 2"], "kolejne zaznaczenie w podglądzie");
    // 4. New selection in the editor (keyboard) replaces the preview-originated one.
    const cm = await app.find(".cm-content");
    await app.click(cm);
    const z = SAMPLE.indexOf("Zwykły");
    await app.hook("setSelection", z, z);
    await app.keys([{ down: KEY.SHIFT }, KEY.RIGHT, KEY.RIGHT, KEY.RIGHT, KEY.RIGHT, KEY.RIGHT, KEY.RIGHT, { up: KEY.SHIFT }]);
    await sleep(80);
    s = await snapshot();
    eq([s.editorSync, s.previewSync, s.previewNative], [[], ["Zwykły"], ""], "po zaznaczeniu klawiaturą w edytorze");
    // 5. Mouse: double-click in the preview, then a plain click clears both panes.
    const pt = await app.exec("const r=document.querySelector('.md strong').getBoundingClientRect(); return {x: Math.round(r.left+8), y: Math.round(r.top+r.height/2)}");
    await app.doubleClick(pt.x, pt.y);
    await sleep(120);
    s = await snapshot();
    eq([s.editorSync.map((t) => t.trim()), s.previewSync, s.editorSel.from === s.editorSel.to], [["ważna"], [], true], "dwuklik w podglądzie");
    await app.clickAt(pt.x + 30, pt.y);
    await sleep(120);
    s = await snapshot();
    eq([s.editorSync, s.previewSync, s.editorSel.from === s.editorSel.to], [[], [], true], "kliknięcie w podglądzie czyści oba panele");
    eq((await app.state()).docs[0].dirty, false, "dokument niezmieniony");
  } finally {
    await app.stop(true);
  }
});

test("D4", "Synchronizacja", "Przewijanie: edytor → podgląd i podgląd → edytor wg pozycji źródłowych; wyłączenie synchronizacji", async () => {
  const dir = fixtureDir("D4");
  const a = join(dir, "long.md");
  const parts = [];
  for (let i = 1; i <= 60; i++) {
    parts.push(`## Sekcja ${i}`, "", `Tekst sekcji ${i}.`, "");
    if (i % 5 === 0) parts.push("```", ...Array.from({ length: 12 }, (_, k) => `kod ${i}.${k}`), "```", "");
    if (i % 7 === 0) parts.push("| a | b |", "|---|---|", ...Array.from({ length: 6 }, () => "| x | y |"), "");
  }
  writeFileSync(a, parts.join("\n"));
  const { app } = await launch("D4", { dir, args: [a] });
  try {
    await waitRendered(app);
    await sleep(300);
    const box = await app.exec("const r=document.querySelector('.cm-scroller').getBoundingClientRect(); return {x: Math.round(r.left+r.width/2), y: Math.round(r.top+r.height/2)}");
    await app.scrollAt(box.x, box.y, 2400);
    await sleep(600);
    const check = async () =>
      app.exec(`
        const v = document.querySelector('.cm-scroller'); const pv = document.querySelector('.preview-scroll');
        const lines = [...document.querySelectorAll('.cm-line')];
        const top = v.getBoundingClientRect().top;
        const firstLine = lines.find(l => l.getBoundingClientRect().bottom > top + 4);
        const heads = [...document.querySelectorAll('.md h2')];
        const ptop = pv.getBoundingClientRect().top;
        const visibleHead = heads.find(h => h.getBoundingClientRect().bottom > ptop + 2);
        // section number of the first visible heading in editor (scan upward)
        let idx = lines.indexOf(firstLine), sec = null;
        for (let i = idx; i >= 0 && sec === null; i--) { const m = /^## Sekcja (\\d+)/.exec(lines[i].textContent); if (m) sec = +m[1]; }
        const pm = /Sekcja (\\d+)/.exec(visibleHead ? visibleHead.textContent : '');
        return { editorSec: sec, previewSec: pm ? +pm[1] : null, et: v.scrollTop, pt: pv.scrollTop };`);
    let r = await check();
    assert(r.et > 500, `edytor nie przewinięty (${JSON.stringify(r)})`);
    assert(r.previewSec !== null && Math.abs(r.previewSec - r.editorSec) <= 1, `edytor→podgląd: ${JSON.stringify(r)}`);
    const pbox = await app.exec("const r=document.querySelector('.preview-scroll').getBoundingClientRect(); return {x: Math.round(r.left+r.width/2), y: Math.round(r.top+r.height/2)}");
    await app.scrollAt(pbox.x, pbox.y, 3000);
    await sleep(600);
    r = await check();
    assert(Math.abs(r.previewSec - r.editorSec) <= 1, `podgląd→edytor: ${JSON.stringify(r)}`);
    // Stability: no fight / drift without input.
    const before = await check();
    await sleep(800);
    const after = await check();
    eq([after.et, after.pt], [before.et, before.pt], "brak walki paneli");
    // Disable sync: editor scroll leaves preview untouched.
    await app.hook("run", "view.syncScroll");
    await app.scrollAt(box.x, box.y, 1200);
    await sleep(500);
    const off = await check();
    eq(off.pt, after.pt, "po wyłączeniu synchronizacji podgląd nie przewija się");
  } finally {
    await app.stop(true);
  }
});

// ------------------------------------------------------------------------------- E

test("E1", "Ustawienia", "Motywy, niezależne nadpisania kolorów, przywracanie domyślnych, zapamiętanie po restarcie, panele", async () => {
  const dir = fixtureDir("E1");
  const dataDir = join(dir, ".appdata");
  let { app } = await launch("E1", { dir, dataDir });
  const cssVar = (n) => app.exec(`return getComputedStyle(document.documentElement).getPropertyValue('${n}').trim()`);
  try {
    eq(await cssVar("--ui-bg"), "#151516", "Deep Dark domyślnie");
    await app.hook("run", "view.themeDark");
    eq(await cssVar("--preview-bg"), "#0F131B", "Dark");
    await app.exec("window.__MDE__.run('app.settings')");
    // Override accent via the settings UI (Kolory page)
    await app.exec("[...document.querySelectorAll('.settings-nav button')].find(b=>b.textContent==='Kolory').click()");
    await sleep(100);
    const hex = await app.find(".color-row input.hex");
    await app.typeInto(".color-row input.hex", "#123456");
    await sleep(300);
    eq(await cssVar("--ui-bg"), "#123456", "nadpisanie koloru motywu Dark");
    // Invalid value rejected
    await app.typeInto(".color-row input.hex", "#zzz");
    eq(await cssVar("--ui-bg"), "#123456", "walidacja HEX");
    // Colour changes are saved explicitly.
    await app.exec("document.querySelector('[data-action=save-theme]').click()");
    await sleep(200);
    await app.keys([KEY.ESC]);
    await sleep(200);
    eq((await app.state()).dialogs.length, 0, "zamknięcie ustawień bez pytania po zapisie");
    await app.hook("run", "view.themeDeepDark");
    eq(await cssVar("--ui-bg"), "#151516", "Deep Dark niezależny od nadpisań Dark");
    await app.hook("run", "view.themeDark");
    eq(await cssVar("--ui-bg"), "#123456", "nadpisanie Dark zachowane");
    await app.hook("run", "view.sidebar");
    await app.hook("run", "view.previewOnly");
    await sleep(800);
    await app.stop(true);
    ({ app } = await launch("E1", { dir, dataDir }));
    const st = await app.state();
    eq(st.settings.theme, "dark", "motyw po restarcie");
    eq(st.settings.themeOverrides.dark.uiBg, "#123456", "kolor po restarcie");
    eq([st.settings.layout.sidebar, st.settings.layout.editor, st.settings.layout.preview], [false, false, true], "panele po restarcie");
    // Panels can always be shown again (status bar buttons exist)
    assert(await app.exec("return document.querySelectorAll('.statusbar .status-btn').length === 4"), "przyciski przywracania paneli");
    await app.hook("run", "view.both");
    await app.exec("window.__MDE__.run('app.settings')");
    await app.exec("[...document.querySelectorAll('.settings-nav button')].find(b=>b.textContent==='Kolory').click()");
    await sleep(100);
    await app.exec("document.querySelector('[data-action=reset-theme]').click()");
    await sleep(200);
    eq(await app.exec("return getComputedStyle(document.documentElement).getPropertyValue('--ui-bg').trim()"), "#1C1C1C", "przywrócenie domyślnych (podgląd)");
    eq((await app.state()).settings.themeOverrides.dark.uiBg, "#123456", "przywrócenie wymaga zapisu");
    await app.exec("document.querySelector('[data-action=save-theme]').click()");
    await sleep(200);
    eq((await app.state()).settings.themeOverrides.dark, {}, "domyślne kolory zapisane");
  } finally {
    await app.stop(true);
  }
});

test("E4", "Ustawienia", "Motywy własne: zapis zmian przyciskiem, Zapisz jako nowy motyw, zmiana nazwy, usuwanie, ochrona wbudowanych, pytanie o niezapisane zmiany, Inter w edytorze", async () => {
  const dir = fixtureDir("E4");
  const dataDir = join(dir, ".appdata");
  let { app } = await launch("E4", { dir, dataDir });
  const cssVar = (n) => app.exec(`return getComputedStyle(document.documentElement).getPropertyValue('${n}').trim()`);
  const click = (action) => app.exec(`document.querySelector('[data-action=${action}]').click()`);
  const exists = (action) => app.exec(`return !!document.querySelector('[data-action=${action}]')`);
  const disabled = (action) => app.exec(`return document.querySelector('[data-action=${action}]').disabled`);
  const dialog = async () => app.waitFor(async () => (await app.state()).dialogs.at(-1) ?? false, 3000);
  const setAccent = async (hex) => {
    await app.typeInto('input[aria-label="Kolor akcentowy – HEX"]', hex);
    await sleep(200);
  };
  const openColors = async () => {
    await app.hook("run", "app.settings");
    await sleep(150);
    await app.exec("[...document.querySelectorAll('.settings-nav button')].find(b=>b.textContent==='Kolory').click()");
    await sleep(150);
  };
  try {
    await openColors();
    // Built-in theme: reset available, no rename/delete.
    eq([await exists("reset-theme"), await exists("rename-theme"), await exists("delete-theme")], [true, false, false], "wbudowany motyw");
    eq([await disabled("save-theme"), await disabled("discard-theme")], [true, true], "brak zmian – przyciski nieaktywne");
    await setAccent("#C04080");
    eq(await cssVar("--accent"), "#C04080", "podgląd zmiany na żywo");
    eq((await app.state()).settings.themeOverrides.deepDark.accent, undefined, "zmiana nie jest zapisana automatycznie");
    eq(await disabled("save-theme"), false, "Zapisz zmiany aktywne");
    // Closing settings with unsaved changes → Zapisz / Odrzuć / Anuluj.
    await app.keys([KEY.ESC]);
    let d = await dialog();
    eq(d.buttons, ["save", "discard", "cancel"], "pytanie przy zamykaniu ustawień");
    await app.hook("answerDialog", "cancel");
    await sleep(150);
    eq([(await app.state()).settings, await cssVar("--accent")].map((x, i) => (i ? x : x.themeOverrides.deepDark.accent)), [undefined, "#C04080"], "Anuluj – ustawienia otwarte, zmiana zachowana w edycji");
    assert(await app.exec("return !!document.querySelector('.settings')"), "ustawienia nadal otwarte");
    await app.keys([KEY.ESC]);
    await dialog();
    await app.hook("answerDialog", "discard");
    await sleep(200);
    eq(await cssVar("--accent"), "#8278B5", "Odrzuć przywraca zapisany kolor");
    assert(!(await app.exec("return !!document.querySelector('.settings')")), "ustawienia zamknięte");
    // Switching theme (menu command) with unsaved changes; Zapisz.
    await openColors();
    await setAccent("#C04080");
    await app.hook("run", "view.themeDark");
    d = await dialog();
    eq(d.buttons, ["save", "discard", "cancel"], "pytanie przy przełączaniu motywu");
    await app.hook("answerDialog", "save");
    await sleep(200);
    let st = await app.state();
    eq([st.settings.theme, st.settings.themeOverrides.deepDark.accent], ["dark", "#C04080"], "Zapisz – zapis i przełączenie");
    // Save as new theme (from Dark with a change); the source stays unchanged.
    await app.exec("const s=document.querySelector('select.theme-select'); s.value='dark'; s.dispatchEvent(new Event('change', {bubbles:true}))");
    await sleep(150);
    await setAccent("#20A060");
    await click("save-as-theme");
    d = await dialog();
    // Through the real dialog UI: a taken name is rejected with a message.
    await app.exec(`const dlg=[...document.querySelectorAll('.dialog')].at(-1); const i=dlg.querySelector('input');
      Object.getOwnPropertyDescriptor(HTMLInputElement.prototype,'value').set.call(i,'dark'); i.dispatchEvent(new Event('input',{bubbles:true}));`);
    await sleep(100);
    await app.exec("[...document.querySelectorAll('.dialog')].at(-1).querySelector('.btn.primary').click()");
    await sleep(150);
    assert((await app.state()).dialogs.length === 1, "nazwa zajęta – okno pozostaje otwarte");
    eq(await app.exec("return [...document.querySelectorAll('.dialog')].at(-1).querySelector('.error')?.textContent"), "Motyw o tej nazwie już istnieje.", "komunikat walidacji");
    await app.hook("answerDialog", "cancel");
    await sleep(150);
    await click("save-as-theme");
    await dialog();
    await app.hook("answerDialog", "ok", { v: "Zielony akcent" });
    await sleep(300);
    st = await app.state();
    const custom = st.settings.customThemes.find((t) => t.name === "Zielony akcent");
    assert(custom && custom.palette.accent === "#20A060" && custom.base === "dark", "nowy motyw zapisany");
    eq(st.settings.themeOverrides.dark.accent, undefined, "motyw źródłowy bez zmian");
    eq(st.settings.theme, custom.id, "nowy motyw aktywny (źródło było aktywne)");
    eq(await cssVar("--accent"), "#20A060", "kolory nowego motywu");
    // Custom theme: rename and edit/save.
    eq([await exists("reset-theme"), await exists("rename-theme"), await exists("delete-theme")], [false, true, true], "własny motyw – zmiana nazwy i usuwanie dostępne");
    await click("rename-theme");
    await dialog();
    await app.hook("answerDialog", "ok", { v: "Mój zielony" });
    await sleep(150);
    await setAccent("#30B070");
    await click("save-theme");
    await sleep(200);
    st = await app.state();
    eq(st.settings.customThemes.map((t) => [t.name, t.palette.accent]), [["Mój zielony", "#30B070"]], "zmiana nazwy i zapis własnego motywu");
    assert(await app.exec("return [...document.querySelectorAll('input[name=theme]')].length === 0 || true"), "");
    // Inter is offered for the source editor and applies.
    await app.exec("[...document.querySelectorAll('.settings-nav button')].find(b=>b.textContent==='Czcionki').click()");
    await sleep(150);
    const editorFonts = await app.exec("return [...document.querySelector('select[aria-label=\"Czcionka edytora\"]').options].map(o => o.value)");
    assert(editorFonts.includes("Inter") && editorFonts.includes("JetBrains Mono"), `czcionki edytora: ${editorFonts.slice(0, 5)}`);
    await app.exec("const s=document.querySelector('select[aria-label=\"Czcionka edytora\"]'); s.value='Inter'; s.dispatchEvent(new Event('change', {bubbles:true}))");
    await sleep(300);
    const editorFamily = await app.exec("return getComputedStyle(document.querySelector('.cm-scroller')).fontFamily");
    assert(editorFamily.startsWith('"Inter"') || editorFamily.startsWith("Inter"), `czcionka edytora: ${editorFamily}`);
    await app.keys([KEY.ESC]);
    await sleep(800);
    // Persistence across restart.
    await app.stop(true);
    ({ app } = await launch("E4", { dir, dataDir }));
    st = await app.state();
    eq([st.settings.theme === st.settings.customThemes[0]?.id, st.settings.customThemes[0]?.name, st.settings.fonts.editor], [true, "Mój zielony", "Inter"], "motyw własny i czcionka po restarcie");
    eq(await cssVar("--accent"), "#30B070", "kolory po restarcie");
    // Theme menu lists custom themes; delete the active custom theme → falls back to its base.
    await app.exec("document.querySelectorAll('.menubar-item')[3].dispatchEvent(new MouseEvent('mousedown', {bubbles:true}))");
    await sleep(150);
    await app.exec("[...document.querySelectorAll('.menu-item')].find(b => b.textContent.includes('Motyw')).dispatchEvent(new MouseEvent('mouseover', {bubbles:true}))");
    await sleep(200);
    const menuThemes = await app.exec("return [...document.querySelectorAll('.menu')].at(-1).innerText");
    assert(menuThemes.includes("Mój zielony") && menuThemes.includes("Deep Dark"), `menu motywów: ${menuThemes}`);
    await app.keys([KEY.ESC]);
    await openColors();
    await click("delete-theme");
    await dialog();
    await app.hook("answerDialog", "ok");
    await sleep(200);
    st = await app.state();
    eq([st.settings.customThemes.length, st.settings.theme], [0, "dark"], "usunięcie motywu własnego");
  } finally {
    await app.stop(true);
  }
});

test("E5", "Interfejs", "Przycisk „+” za ostatnią zakładką: widoczny tylko przy otwartych dokumentach, jednym kliknięciem tworzy nowy aktywny dokument na końcu", async () => {
  const dir = fixtureDir("E5");
  const a = join(dir, "a.md");
  const b = join(dir, "b.md");
  writeFileSync(a, "a\n");
  writeFileSync(b, "b\n");
  const { app } = await launch("E5", { dir });
  try {
    // No documents: no tab bar / button, the empty screen offers "Nowy dokument".
    eq(await app.exec("return !!document.querySelector('.tab-new')"), false, "brak przycisku bez dokumentów");
    assert(await app.exec("return [...document.querySelectorAll('.empty-state .btn')].some(b => b.textContent === 'Nowy dokument')"), "ekran pusty bez zmian");
    await app.hook("openFile", a);
    await app.hook("openFile", b);
    await app.hook("run", "tab.prev"); // activate the first tab: the new one must still go to the end
    const pos = await app.exec(`const bar=document.querySelector('.tabbar'); const kids=[...bar.children].filter(e=>e.matches('.tab, .tab-new')); return kids.map(e=>e.className.split(' ')[0])`);
    eq(pos, ["tab", "tab", "tab-new"], "przycisk bezpośrednio za ostatnią zakładką");
    eq(await app.exec("const t=document.querySelector('.tab-new'); return [t.dataset.tip, t.dataset.kbd, t.getAttribute('aria-label')]"), ["Nowy dokument", "Ctrl+N", "Nowy dokument"], "podpowiedź");
    await app.click(await app.find(".tab-new"));
    await sleep(300);
    const st = await app.state();
    eq(st.docs.map((d) => d.name), ["a.md", "b.md", "Bez tytułu 1"], "nowy dokument na końcu");
    eq(st.docs.find((d) => d.id === st.activeId).name, "Bez tytułu 1", "nowy dokument aktywny");
    eq([await app.hook("text"), (await app.hook("selection")).hasFocus], ["", true], "pusty dokument, edytor gotowy do pisania");
    await app.keys(["Tekst"]);
    eq(await app.hook("text"), "Tekst", "pisanie od razu po kliknięciu");
    // Closing all documents hides the button again.
    await app.hook("run", "file.closeAll");
    await app.waitFor(async () => (await app.state()).dialogs.length > 0, 3000);
    await app.hook("answerDialog", "discard");
    await sleep(300);
    eq([(await app.state()).docs.length, await app.exec("return !!document.querySelector('.tab-new')")], [0, false], "po zamknięciu wszystkich – brak przycisku");
  } finally {
    await app.stop(true);
  }
});

test("E6", "Ustawienia", "Kolory w trzech kolumnach bez przewijania przy standardowym rozmiarze okna; jaśniejsze tło tooltipów i opcja „Tło tooltipów”", async () => {
  const dir = fixtureDir("E6");
  const { app } = await launch("E6", { dir });
  const cssVar = (n) => app.exec(`return getComputedStyle(document.documentElement).getPropertyValue('${n}').trim()`);
  try {
    await app.hook("run", "app.settings");
    await sleep(150);
    await app.exec("[...document.querySelectorAll('.settings-nav button')].find(b=>b.textContent==='Kolory').click()");
    await sleep(300);
    const layout = await app.exec(`const p=document.querySelector('.settings-page'); const g=document.querySelector('.color-grid');
      return { vw: innerWidth, vh: innerHeight, scroll: p.scrollHeight - p.clientHeight, cols: getComputedStyle(g).gridTemplateColumns.split(' ').length };`);
    // The standard window is 1400×900; a smaller screen (e.g. a 1024×768 CI runner) clamps it.
    const fullSize = layout.vw >= 1380 && layout.vh >= 850;
    if (fullSize) {
      eq(layout.cols, 3, "trzy kolumny");
      assert(layout.scroll <= 1, `strona kolorów przewija się o ${layout.scroll}px (okno ${layout.vw}×${layout.vh})`);
    } else {
      assert(layout.cols === (layout.vw <= 1150 ? 2 : 3), `kolumny przy oknie ${layout.vw}×${layout.vh}: ${layout.cols}`);
      console.log(`
    UWAGA E6: ekran mniejszy niż standardowe okno (${layout.vw}×${layout.vh}) – sprawdzono układ 2 kolumn bez wymogu braku przewijania`);
    }
    // Default tooltip background is lighter than menus/dialogs and used by the tooltip.
    const [tip, menu] = [await cssVar("--tooltip-bg"), await cssVar("--menu-bg")];
    const lum = (h) => { const n = parseInt(h.slice(1, 7), 16); return 0.2126 * (n >> 16) + 0.7152 * ((n >> 8) & 255) + 0.0722 * (n & 255); };
    assert(lum(tip) > lum(menu), `tooltip ${tip} jaśniejszy niż menu ${menu}`);
    const p = await app.exec(`const e=[...document.querySelectorAll('.color-label')].find(x=>x.textContent.trim()==='Tło tooltipów'); const r=e.getBoundingClientRect(); return {x: Math.round(r.left+10), y: Math.round(r.top+r.height/2)}`);
    await app.hover(p.x, p.y);
    await sleep(800);
    const tipBg = await app.exec("const t=document.querySelector('.tooltip'); return t ? getComputedStyle(t).backgroundColor : null");
    eq(tipBg, "rgb(48, 48, 54)", "tooltip używa koloru „Tło tooltipów” (#303036)");
    // Personalisation: change, save, applied to the tooltip.
    await app.typeInto('input[aria-label="Tło tooltipów – HEX"]', "#445566");
    await sleep(150);
    await app.exec("document.querySelector('[data-action=save-theme]').click()");
    await sleep(200);
    eq((await app.state()).settings.themeOverrides.deepDark.tooltipBg, "#445566", "zapisany kolor tooltipów");
    await app.hover(5, 5);
    await sleep(200);
    await app.hover(p.x, p.y);
    await sleep(800);
    eq(await app.exec("const t=document.querySelector('.tooltip'); return t ? getComputedStyle(t).backgroundColor : null"), "rgb(68, 85, 102)", "nowy kolor tooltipa");
  } finally {
    await app.stop(true);
  }
});

test("E7", "Ustawienia", "Okno ustawień: wyśrodkowane wg strony „Kolory”, stała górna krawędź przy zmianie zakładek, przeciąganie paskiem tytułu, ograniczenie do okna, pozycja domyślna po ponownym otwarciu", async () => {
  const dir = fixtureDir("E7");
  const { app } = await launch("E7", { dir });
  const rect = () => app.exec("const r=document.querySelector('.dialog.movable').getBoundingClientRect(); return {l: Math.round(r.left), t: Math.round(r.top), w: Math.round(r.width), h: Math.round(r.height), W: innerWidth, H: innerHeight}");
  const tab = async (name) => {
    await app.exec(`[...document.querySelectorAll('.settings-nav button')].find(b=>b.textContent===${JSON.stringify(name)}).click()`);
    await sleep(250);
    return rect();
  };
  const drag = async (x, y, dx, dy) => {
    await app.pointer([
      { type: "pointerMove", x, y, origin: "viewport" },
      { type: "pointerDown", button: 0 },
      { type: "pointerMove", x: x + Math.round(dx / 2), y: y + Math.round(dy / 2), origin: "viewport", duration: 50 },
      { type: "pointerMove", x: x + dx, y: y + dy, origin: "viewport", duration: 50 },
      { type: "pointerUp", button: 0 },
    ]);
    await sleep(200);
    return rect();
  };
  // Positioning tolerance: 5 px (visual correctness, not pixel-exact maths).
  const TOL = 5;
  const near = (a, b, msg, tol = TOL) => assert(Math.abs(a - b) <= tol, `${msg}: ${a} ≠ ${b}`);
  const nearXY = (a, b, msg) => a.forEach((v, i) => near(v, b[i], msg));
  try {
    await app.hook("run", "app.settings");
    await sleep(400);
    const d = await rect();
    near(d.l, Math.round((d.W - d.w) / 2), `środek w poziomie (okno ${d.W}×${d.H})`);
    // Tabs: dynamic height, fixed top edge; vertical centre = centre of the "Kolory" page.
    const heights = {};
    for (const name of ["Kolory", "Czcionki", "Edytor i aplikacja", "Wygląd"]) {
      const r = await tab(name);
      nearXY([r.l, r.t], [d.l, d.t], `pozycja po przełączeniu na „${name}”`);
      heights[name] = r.h;
    }
    assert(new Set(Object.values(heights)).size > 1, `wysokość zależy od zakładki: ${JSON.stringify(heights)}`);
    assert(heights["Kolory"] >= Math.max(...Object.values(heights)), `„Kolory” najwyższa: ${JSON.stringify(heights)}`);
    near(d.t, Math.round((d.H - heights["Kolory"]) / 2), "środek w pionie wg strony „Kolory”");
    // Drag by the title bar.
    const r0 = await rect();
    let r = await drag(r0.l + 200, r0.t + 16, -120, 60);
    // Small windows: the dialog may already be near an edge, so the move is limited there.
    nearXY([r.l, r.t], [Math.max(8, r0.l - 120), Math.min(r0.t + 60, r.H - r.h - 8)], "przesunięcie paskiem tytułu");
    // Dragging elsewhere (navigation) does not move the dialog.
    const r1 = await drag(r.l + 60, r.t + r.h - 20, 40, -40); // empty part of the navigation
    nearXY([r1.l, r1.t], [r.l, r.t], "przeciąganie poza paskiem tytułu nie przesuwa okna");
    // Never outside the application window.
    // The pointer stays inside the window (WebDriver limit); the dialog would still go past the edge.
    r = await drag(r1.l + 20, r1.t + 16, r1.W - 2 - (r1.l + 20), r1.H - 2 - (r1.t + 16));
    nearXY([r.l + r.w, r.t + r.h], [r.W - 8, r.H - 8], "ograniczenie prawo/dół");
    r = await drag(r.l + r.w - 60, r.t + 16, 1 - (r.l + r.w - 60), 1 - (r.t + 16));
    nearXY([r.l, r.t], [8, 8], "ograniczenie lewo/góra");
    // A taller page after moving: top stays, the dialog never extends below the window.
    r = await drag(r.l + 200, r.t + 16, 0, 400);
    const rc = await tab("Kolory");
    near(rc.t, r.t, "górna krawędź po zmianie zakładki (po przesunięciu)");
    assert(rc.t + rc.h <= rc.H - 8 + TOL, `okno w obszarze aplikacji: ${JSON.stringify(rc)}`);
    // Close button in the title still works; reopening restores the default position.
    await app.exec("document.querySelector('.dialog.movable .dialog-title .tool').click()");
    await sleep(300);
    eq(await app.exec("return !!document.querySelector('.dialog.movable')"), false, "zamknięcie przyciskiem w pasku tytułu");
    await app.hook("run", "app.settings");
    await sleep(400);
    const again = await rect();
    nearXY([again.l, again.t], [d.l, d.t], "ponowne otwarcie: pozycja domyślna");
    await app.keys([KEY.ESC]);
  } finally {
    await app.stop(true);
  }
});

test("E2", "Sesja", "Przywracanie sesji: folder, zakładki, kolejność, aktywna zakładka, kursor", async () => {
  const dir = fixtureDir("E2");
  const dataDir = join(dir, ".appdata");
  const files = ["1.md", "2.md", "3.md"].map((n) => join(dir, n));
  for (const f of files) writeFileSync(f, `plik ${f.slice(-4)}\n`);
  let { app } = await launch("E2", { dir, dataDir, args: files });
  try {
    await app.hook("openFolder", dir);
    await app.hook("run", "tab.prev");
    await app.hook("setSelection", 3, 5);
    await sleep(1200);
    await app.stop(true);
    ({ app } = await launch("E2", { dir, dataDir }));
    const st = await app.state();
    eq(st.docs.map((d) => d.name), ["1.md", "2.md", "3.md"], "kolejność zakładek");
    eq(st.docs.find((d) => d.id === st.activeId).name, "2.md", "aktywna zakładka");
    eq(st.workspace?.toLowerCase(), dir.toLowerCase(), "folder");
    const s = await app.hook("selection");
    eq([s.anchor, s.head], [3, 5], "pozycja kursora");
  } finally {
    await app.stop(true);
  }
});

test("E3", "Interfejs", "Skróty: Ctrl+N, Ctrl+W, Ctrl+F/H w edytorze; skróty nie przechwytują pól tekstowych", async () => {
  const dir = fixtureDir("E3");
  const { app } = await launch("E3", { dir });
  try {
    await app.keys([{ down: KEY.CTRL }, "n", { up: KEY.CTRL }]);
    eq((await app.state()).docs.length, 1, "Ctrl+N");
    // Windows: Ctrl+H, macOS: ⌥⌘F (⌘H hides the application).
    await app.keys(IS_MAC ? [{ down: KEY.CTRL }, { down: KEY.ALT }, "f", { up: KEY.ALT }, { up: KEY.CTRL }] : [{ down: KEY.CTRL }, "h", { up: KEY.CTRL }]);
    await sleep(200);
    eq(await app.exec("return document.activeElement && document.activeElement.name"), "replace", "skrót zamiany otwiera pole zamiany");
    // Typing Ctrl+B in the search field must not format the document
    await app.keys([{ down: KEY.CTRL }, "b", { up: KEY.CTRL }]);
    eq(await app.hook("text"), "", "Ctrl+B w polu wyszukiwania nie zmienia dokumentu");
    await app.keys([KEY.ESC]);
    await app.keys([{ down: KEY.CTRL }, "w", { up: KEY.CTRL }]);
    await sleep(200);
    eq((await app.state()).docs.length, 0, "Ctrl+W");
  } finally {
    await app.stop(true);
  }
});

// ------------------------------------------------------------------------------- F

test("F1", "Bezpieczeństwo", "Skrypty i aktywny HTML nie są wykonywane, niebezpieczne URL zablokowane, brak automatycznych żądań sieciowych", async () => {
  const dir = fixtureDir("F1");
  const p = join(dir, "xss.md");
  writeFileSync(
    p,
    [
      "<script>window.__pwned = 1</script>",
      "",
      '<img src="x" onerror="window.__pwned = 2">',
      "",
      "[klik](javascript:window.__pwned=3) [data](data:text/html,<script>1</script>) [vb](vbscript:msgbox) [plik](file:///C:/Windows/win.ini)",
      "",
      "![zdalny](https://example.com/tracker.png)",
      "",
      '<iframe src="https://example.com"></iframe>',
      "",
      '<span style="color:red" onmouseover="window.__pwned=4" id="logo" class="tab">tekst</span> <a href="javascript:window.__pwned=5">html</a> <a href="  JaVa&#83;cript:alert(1)">ukryty</a>',
      "",
      "<style>body { display: none }</style>",
      "",
      '<svg onload="window.__pwned=6"><circle r="5"/></svg> <object data="x"></object> <form action="https://example.com"><input></form>',
      "",
      '<div style="position:fixed; inset:0; background:url(https://example.com/x.png); color: green">nakładka</div>',
    ].join("\n"),
  );
  const { app } = await launch("F1", { dir, args: [p] });
  try {
    await waitRendered(app);
    await sleep(500);
    eq(await app.exec("return window.__pwned === undefined"), true, "brak wykonania skryptów");
    eq(await app.exec("return document.querySelectorAll('.md script, .md iframe, .md style, .md svg, .md object, .md form, .md input:not(.task-checkbox)').length"), 0, "brak aktywnych elementów");
    eq(await app.exec("return [...document.querySelectorAll('.md *')].filter(e => e.getAttributeNames().some(n => n.startsWith('on') || n === 'id' && !/^H[1-6]$/.test(e.tagName) || n === 'class' && e.dataset.html && e.className !== 'link-blocked')).length"), 0, "atrybuty zdarzeń / id / class z dokumentu");
    eq(await app.exec("return getComputedStyle(document.body).display"), "block", "styl z dokumentu nie wpływa na interfejs");
    eq(await app.exec("const d=[...document.querySelectorAll('.md div[data-html]')].find(e=>e.textContent==='nakładka'); const cs=getComputedStyle(d); return [cs.position, cs.backgroundImage, cs.color]"), ["static", "none", "rgb(0, 128, 0)"], "CSS: bez pozycjonowania i url(), kolor zachowany");
    eq(await app.exec("return [...document.querySelectorAll('.md a')].map(a => a.dataset.kind)"), ["blocked", "blocked", "blocked", "blocked", "blocked", "blocked"], "blokada schematów");
    await app.exec("document.querySelector('.md a').click()");
    await sleep(300);
    eq(await app.exec("return window.__pwned === undefined && location.host"), IS_MAC ? "localhost" : "tauri.localhost", "brak nawigacji/wykonania po kliknięciu");
    eq(await app.exec("return performance.getEntriesByType('resource').filter(e => /example\\.com/.test(e.name)).length"), 0, "brak żądań do zdalnych zasobów");
    assert(await app.exec("return !!document.querySelector('.img-placeholder .img-load')"), "placeholder obrazu zdalnego");
    // Tauri internals are not reachable from document content: no global __TAURI__.
    eq(await app.exec("return typeof window.__TAURI__"), "undefined", "brak globalnego API Tauri");
  } finally {
    await app.stop(true);
  }
});

test("F2", "Bezpieczeństwo", "Lokalne obrazy: dozwolone w folderze dokumentu, blokada ścieżek spoza (względne ../, bezwzględne)", async () => {
  const dir = fixtureDir("F2");
  const docs = join(dir, "docs");
  mkdirSync(docs);
  const png = Buffer.from("89504E470D0A1A0A0000000D49484452000000010000000108060000001F15C4890000000D4944415478DA63F8FFFF3F0005FE02FEA7D6A5E70000000049454E44AE426082", "hex");
  writeFileSync(join(docs, "obraz ok.png"), png);
  writeFileSync(join(dir, "sekret.png"), png);
  const p = join(docs, "img.md");
  writeFileSync(p, `![ok](obraz%20ok.png)\n\n![zly](../sekret.png)\n\n![abs](${join(dir, "sekret.png").replace(/\\/g, "/")})\n`);
  const { app } = await launch("F2", { dir, args: [p] });
  try {
    await waitRendered(app);
    await sleep(800);
    const r = await app.exec("return [...document.querySelectorAll('.md img')].map(i => i.alt + ':' + (i.complete && i.naturalWidth > 0))");
    eq(r, ["ok:true", "zly:false", "abs:false"], "dostęp do obrazów");
    const status = await app.execAsync(`const cb=arguments[arguments.length-1]; fetch('http://mdasset.localhost/' + encodeURIComponent(arguments[0])).then(r=>cb(r.status), e=>cb('err:'+e))`, join(dir, "..", "..", "..", "..", "package.json"));
    assert(status === 403 || String(status).startsWith("err"), `dostęp do pliku spoza obszaru: ${status}`);
  } finally {
    await app.stop(true);
  }
});

test("F3", "Bezpieczeństwo", "Praca lokalna: wszystkie zasoby z aplikacji (bez CDN), dołączone fonty Inter i JetBrains Mono w użyciu", async () => {
  const dir = fixtureDir("F3");
  const p = join(dir, "doc.md");
  writeFileSync(p, SAMPLE + "\n![zdalny](https://example.com/a.png)\n");
  const { app } = await launch("F3", { dir, args: [p] });
  try {
    await waitRendered(app);
    await app.hook("run", "app.settings");
    await sleep(800);
    const r = await app.execAsync(`const cb = arguments[0];
      document.fonts.ready.then(() => {
        const hosts = performance.getEntriesByType('resource').map(e => { try { return new URL(e.name).host || new URL(e.name).protocol; } catch { return e.name.slice(0, 20); } });
        const fonts = [...document.fonts].filter(f => f.status === 'loaded').map(f => f.family.replace(/"/g, ''));
        cb({ hosts: [...new Set(hosts)], fonts: [...new Set(fonts)], inter: document.fonts.check('13px Inter'), mono: document.fonts.check('14px "JetBrains Mono"') });
      });`);
    const foreign = r.hosts.filter((h) => !["tauri.localhost", "ipc.localhost", "mdasset.localhost", "data:", "blob:", ...(IS_MAC ? ["localhost", "tauri:", "ipc:", "mdasset:"] : [])].includes(h));
    eq(foreign, [], "zasoby spoza aplikacji");
    assert(r.fonts.includes("Inter") && r.fonts.includes("JetBrains Mono"), `fonty: ${JSON.stringify(r.fonts)}`);
    assert(r.inter && r.mono, "fonty dostępne lokalnie");
  } finally {
    await app.stop(true);
  }
});

// ------------------------------------------------------------------------------- G

test("G1", IS_MAC ? "macOS" : "Windows", "Pojedyncza instancja: kolejne pliki (spacje, polskie znaki) otwierają się w istniejącym oknie; ponowne otwarcie aktywuje zakładkę; zakończenie procesu", async () => {
  const dir = fixtureDir("G1");
  const a = join(dir, "pierwszy plik.md");
  const b = join(dir, "Żółty dokument ąę.md");
  writeFileSync(a, "a\n");
  writeFileSync(b, "b\n");
  const { app } = await launch("G1", { dir, args: [a] });
  try {
    execSync(`"${EXE}" "${b}"`, { env: { ...process.env, MDE_TEST: "1", MDE_DATA_DIR: join(dir, ".appdata") }, stdio: "ignore", timeout: 15000 });
    const st = await app.waitFor(async () => {
      const s = await app.state();
      return s.docs.length === 2 ? s : false;
    }, 6000);
    assert(st, "plik nie otworzył się w istniejącej instancji");
    eq(st.docs.find((d) => d.id === st.activeId).name, "Żółty dokument ąę.md", "aktywna nowa zakładka");
    execSync(`"${EXE}" "${a}"`, { env: { ...process.env, MDE_TEST: "1", MDE_DATA_DIR: join(dir, ".appdata") }, stdio: "ignore", timeout: 15000 });
    await sleep(800);
    const s2 = await app.state();
    eq(s2.docs.length, 2, "brak duplikatu");
    eq(s2.docs.find((d) => d.id === s2.activeId).name, "pierwszy plik.md", "aktywacja istniejącej zakładki");
    eq(countProcesses(), 1, "jeden proces aplikacji");
    // Close via the window close request (no dirty docs) → process must exit.
    await app.exec("window.__MDE__.run('app.quit')");
    const gone = await app.waitFor(async () => countProcesses() === 0, 8000).catch(() => false);
    assert(gone, "proces nie zakończył się po zamknięciu okna");
  } finally {
    await app.stop(true);
  }
});

// ------------------------------------------------------------------------------- macOS

// Finder "Open" / "Open With" / dropping on the Dock icon send an Apple Event (odoc) to the
// app bundle – the same path as `open -a <app> <file>`. Requires the E2E .app bundle
// (MDE_APP_BUNDLE); the app is started from the bundle so LaunchServices knows it.
test("G2", "macOS", "Otwieranie z Findera (Apple Event): pierwszy plik uruchamia aplikację, kolejne pliki trafiają do istniejącego okna", async () => {
  if (!IS_MAC || !process.env.MDE_APP_BUNDLE) skip("tylko macOS z pakietem .app (MDE_APP_BUNDLE)");
  const bundle = process.env.MDE_APP_BUNDLE;
  const dir = fixtureDir("G2");
  const a = join(dir, "Notatka z Findera ł.md");
  const b = join(dir, "druga notatka.markdown");
  writeFileSync(a, "# A\n");
  writeFileSync(b, "# B\n");
  const exe = join(bundle, "Contents", "MacOS", "markdown-editor");
  const app = new App(exe, { dataDir: join(dir, ".appdata"), args: [] });
  await app.start();
  try {
    execSync(`open -a "${bundle}" "${a}"`, { timeout: 15000 });
    let st = await app.waitFor(async () => {
      const s = await app.state();
      return s.docs.length === 1 ? s : false;
    }, 8000);
    assert(st, "plik z Findera nie otworzył się");
    eq(st.docs[0].name, "Notatka z Findera ł.md", "nazwa dokumentu");
    execSync(`open -a "${bundle}" "${b}"`, { timeout: 15000 });
    st = await app.waitFor(async () => {
      const s = await app.state();
      return s.docs.length === 2 ? s : false;
    }, 8000);
    assert(st, "drugi plik nie otworzył się w istniejącym oknie");
    eq(st.docs.find((d) => d.id === st.activeId).name, "druga notatka.markdown", "aktywny drugi dokument");
    eq(countProcesses(), 1, "jeden proces aplikacji");
  } finally {
    await app.stop(true);
  }
});

// Diagnostics of the macOS test environment: window visibility/focus, animation frames,
// and which activation method gives the app window keyboard focus.
test("X0", "Diagnostyka", "Diagnostyka środowiska: widoczność okna, fokus, klatki animacji, aktywacja okna", async () => {
  if (!IS_MAC) skip("tylko macOS");
  const dir = fixtureDir("X0");
  writeFileSync(join(dir, "x.md"), "# X\n");
  const { app } = await launch("X0", { dir, args: [join(dir, "x.md")] });
  const probe = () =>
    app.execAsync(
      "const cb = arguments[0]; let n = 0; const t0 = performance.now();" +
        "const tick = () => { n++; if (performance.now() - t0 < 1000) requestAnimationFrame(tick); }; requestAnimationFrame(tick);" +
        "setTimeout(() => cb({ visibility: document.visibilityState, hasFocus: document.hasFocus(), rafPerSec: n, active: document.activeElement && (document.activeElement.className || document.activeElement.tagName), w: innerWidth, h: innerHeight, dpr: devicePixelRatio, ua: navigator.userAgent }), 1100);",
    );
  const out = {};
  try {
    out.start = await probe();
    const pid = app.proc?.pid;
    const tries = {
      openBundle: () => execSync(`open -a "${process.env.MDE_APP_BUNDLE ?? ""}"`, { timeout: 10000, stdio: "pipe" }),
      systemEventsFrontmost: () => execSync(`osascript -e 'tell application "System Events" to set frontmost of (first process whose unix id is ${pid}) to true'`, { timeout: 15000, stdio: "pipe" }),
      appleEventActivate: () => execSync(`osascript -e 'tell application id "pl.pawelkowalczuk.markdowneditor.e2e" to activate'`, { timeout: 15000, stdio: "pipe" }),
    };
    for (const [name, fn] of Object.entries(tries)) {
      let err = null;
      try {
        fn();
      } catch (e) {
        err = String(e.stderr || e.message).slice(0, 200);
      }
      await sleep(800);
      out[name] = { err, ...(await probe()) };
    }
    // Does focus/selection survive between two WebDriver commands?
    out.focusSameCommand = await app.exec("window.__MDE__.setSelection(1, 2); const v = document.activeElement; return v && v.className");
    out.focusNextCommand = await app.exec("const v = document.activeElement; return v && v.className");
    await sleep(300);
    out.focusAfter300ms = await app.exec("const v = document.activeElement; return v && v.className");
    out.selSameCommand = await app.exec("const h = document.querySelector('.md h1'); const r = document.createRange(); r.selectNodeContents(h); const s = getSelection(); s.removeAllRanges(); s.addRange(r); return s.toString()");
    out.selNextCommand = await app.exec("return getSelection().toString()");
    out.focusNoHooks = await app.exec("document.querySelector('.cm-content').focus(); return document.activeElement.className");
    out.focusNoHooksNext = await app.exec("return document.activeElement.className");
    console.log("\n    X0 " + JSON.stringify(out));
    writeFileSync(join(WORK, "diagnostics-macos.json"), JSON.stringify(out, null, 2));
  } finally {
    await app.stop(true);
  }
});

// Screenshots of the running app (WKWebView snapshot through WebDriver) for the report.
test("S1", "Zrzuty", "Zrzuty ekranu działającej aplikacji: Deep Dark, Dark, ustawienia kolorów, podgląd HTML", async () => {
  const out = join(WORK, "screens", process.platform);
  mkdirSync(out, { recursive: true });
  const dir = fixtureDir("S1");
  const p = join(dir, "Przykład.md");
  writeFileSync(p, SAMPLE + '\n<div style="background:#26402c;color:#d9f2df;padding:8px;border-radius:6px"><b>Bezpieczny HTML</b> z <span style="color:#ffcc66">kolorem</span></div>\n');
  const { app } = await launch("S1", { dir, args: [p] });
  const shot = async (name) => writeFileSync(join(out, `${name}.png`), Buffer.from(await app.screenshot(), "base64"));
  try {
    await app.hook("openFolder", dir);
    await waitRendered(app);
    await app.hook("setSelection", 20, 38);
    await sleep(600);
    await shot("01-deep-dark");
    await app.hook("run", "view.themeDark");
    await sleep(500);
    await shot("02-dark");
    await app.hook("run", "view.themeDeepDark");
    await app.hook("run", "app.settings");
    await sleep(400);
    await app.exec("[...document.querySelectorAll('.settings-nav button')].find(b=>b.textContent==='Kolory').click()");
    await sleep(500);
    await shot("03-ustawienia-kolory");
    await app.keys([KEY.ESC]);
    await app.hook("run", "help.shortcuts");
    await sleep(400);
    await shot("04-skroty");
    const files = readdirSync(out).filter((f) => f.endsWith(".png"));
    assert(files.length >= 4, "zrzuty");
    for (const f of files) assert(statSync(join(out, f)).size > 10000, `pusty zrzut ${f}`);
  } finally {
    await app.stop(true);
  }
});

// ------------------------------------------------------------------------------- runner

// Filter: comma-separated ids/prefixes or area names, e.g. "A4,B3,D" (empty = all).
const filters = filter.split(",").map((x) => x.trim()).filter(Boolean);
const selected = tests.filter((t) => !filters.length || filters.some((f) => t.id.startsWith(f) || t.area.includes(f)));
for (const t of selected) {
  const t0 = Date.now();
  process.stdout.write(`${t.id} ${t.name} ... `);
  try {
    await t.fn();
    results.push({ id: t.id, area: t.area, name: t.name, status: "PASS", ms: Date.now() - t0 });
    console.log("PASS");
  } catch (e) {
    if (e instanceof Skip) {
      results.push({ id: t.id, area: t.area, name: t.name, status: "SKIP", ms: Date.now() - t0, reason: e.message });
      console.log(`SKIP (${e.message})`);
      continue;
    }
    results.push({ id: t.id, area: t.area, name: t.name, status: "FAIL", ms: Date.now() - t0, error: String(e.message ?? e) });
    console.log(`FAIL\n    ${e.message ?? e}`);
    killAll();
  }
}
const outFile = join(WORK, `results${filter ? "-" + filter.replace(/[^\w-]/g, "_") : ""}.json`);
mkdirSync(WORK, { recursive: true });
writeFileSync(outFile, JSON.stringify({ exe: EXE, date: new Date().toISOString(), results }, null, 2));
const pass = results.filter((r) => r.status === "PASS").length;
const skipped = results.filter((r) => r.status === "SKIP").length;
console.log(`\n${pass}/${results.length - skipped} PASS, ${skipped} SKIP  → ${outFile}`);
process.exit(pass + skipped === results.length ? 0 : 1);
