import { useEffect, useMemo, useState } from "react";
import { X } from "lucide-react";
import { Modal } from "./Common";
import { ColorPicker } from "./ColorPicker";
import { getApp, setApp, useApp } from "../state/store";
import { applyCodeBlock, commands } from "../app/commands";
import { updateSettings } from "../app/persist";
import { getView } from "../docs/runtime";
import { insertLink, linkContext } from "../editor/commands";
import { COLOR_GROUPS, DEFAULT_PALETTES, HEX_RE, THEME_NAMES, effectivePalette, type Palette, type ThemeId } from "../settings/themes";
import { BUNDLED_FONTS, DEFAULT_SETTINGS, LIMITS, sanitizeFontName, type Fonts } from "../settings/settings";
import { api } from "../lib/api";
import { restoreRecovered, discardRecovered, type RecoveryChoice } from "../app/startup";

// ---------------------------------------------------------------- Link

export function LinkDialog() {
  const init = useApp((s) => s.linkDialog);
  const [text, setText] = useState(init?.text ?? "");
  const [url, setUrl] = useState(init?.url ?? "");
  if (!init) return null;
  const close = () => {
    setApp({ linkDialog: null });
    getView()?.focus();
  };
  const ok = () => {
    const v = getView();
    if (!v || !url.trim()) return;
    insertLink(v.state, (tr) => v.dispatch(tr), linkContext(v.state), text, url);
    close();
  };
  const onEnter = (e: React.KeyboardEvent) => e.key === "Enter" && (e.preventDefault(), ok());
  return (
    <Modal onCancel={close} label="Wstaw link">
      <div className="dialog-title">Wstaw link</div>
      <div className="dialog-body">
        <div className="field">
          <label htmlFor="ln-text">Tekst</label>
          <input id="ln-text" className="input" value={text} onChange={(e) => setText(e.target.value)} onKeyDown={onEnter} data-autofocus={init.text ? undefined : ""} spellCheck={false} />
        </div>
        <div className="field">
          <label htmlFor="ln-url">Adres URL</label>
          <input id="ln-url" className="input" value={url} placeholder="https://" onChange={(e) => setUrl(e.target.value)} onKeyDown={onEnter} data-autofocus={init.text ? "" : undefined} spellCheck={false} />
        </div>
      </div>
      <div className="dialog-buttons">
        <button className="btn primary" disabled={!url.trim()} onClick={ok}>
          Wstaw
        </button>
        <button className="btn" onClick={close}>
          Anuluj
        </button>
      </div>
    </Modal>
  );
}

// ---------------------------------------------------------------- Code block

const COMMON_LANGS = ["bash", "c", "cpp", "csharp", "css", "diff", "go", "html", "java", "javascript", "json", "kotlin", "markdown", "php", "powershell", "python", "ruby", "rust", "sql", "swift", "typescript", "xml", "yaml"];

export function CodeBlockDialog() {
  const open = useApp((s) => s.codeDialog);
  const [lang, setLang] = useState("");
  if (!open) return null;
  const close = () => {
    setApp({ codeDialog: false });
    getView()?.focus();
  };
  const ok = () => {
    setApp({ codeDialog: false });
    applyCodeBlock(lang.trim());
  };
  return (
    <Modal onCancel={close} label="Blok kodu">
      <div className="dialog-title">Blok kodu</div>
      <div className="dialog-body">
        <div className="field">
          <label htmlFor="cb-lang">Język (opcjonalnie)</label>
          <input
            id="cb-lang"
            className="input"
            list="cb-langs"
            value={lang}
            placeholder="np. typescript"
            data-autofocus=""
            spellCheck={false}
            onChange={(e) => setLang(e.target.value.replace(/[`\s]/g, ""))}
            onKeyDown={(e) => e.key === "Enter" && (e.preventDefault(), ok())}
          />
          <datalist id="cb-langs">
            {COMMON_LANGS.map((l) => (
              <option key={l} value={l} />
            ))}
          </datalist>
        </div>
      </div>
      <div className="dialog-buttons">
        <button className="btn primary" onClick={ok}>
          Wstaw
        </button>
        <button className="btn" onClick={close}>
          Anuluj
        </button>
      </div>
    </Modal>
  );
}

// ---------------------------------------------------------------- Settings

function Toggle({ label, checked, onChange }: { label: string; checked: boolean; onChange: (v: boolean) => void }) {
  return (
    <label className="setting-row">
      <input type="checkbox" className="check" checked={checked} onChange={(e) => onChange(e.target.checked)} />
      <span className="name">{label}</span>
    </label>
  );
}

function NumberField({ label, value, min, max, step, onChange, unit }: { label: string; value: number; min: number; max: number; step: number; onChange: (v: number) => void; unit?: string }) {
  const [text, setText] = useState(String(value));
  useEffect(() => setText(String(value)), [value]);
  const n = Number(text.replace(",", "."));
  const valid = text.trim() !== "" && Number.isFinite(n) && n >= min && n <= max;
  return (
    <div className="setting-row">
      <span className="name">{label}</span>
      <input
        className={`input num${valid ? "" : " invalid"}`}
        type="number"
        min={min}
        max={max}
        step={step}
        value={text}
        title={`Zakres ${min}–${max}${unit ? " " + unit : ""}`}
        onChange={(e) => {
          setText(e.target.value);
          const v = Number(e.target.value.replace(",", "."));
          if (Number.isFinite(v) && v >= min && v <= max) onChange(v);
        }}
        onBlur={() => !valid && setText(String(value))}
      />
      <span style={{ width: 22, color: "var(--text-muted)" }}>{unit}</span>
    </div>
  );
}

function FontField({ label, value, fonts, onChange }: { label: string; value: string; fonts: string[]; onChange: (v: string) => void }) {
  const [text, setText] = useState(value);
  useEffect(() => setText(value), [value]);
  const id = `font-${label}`;
  return (
    <div className="setting-row">
      <span className="name">{label}</span>
      <input
        className="input font"
        list={id}
        value={text}
        spellCheck={false}
        onChange={(e) => {
          setText(e.target.value);
          const s = sanitizeFontName(e.target.value, "");
          if (s) onChange(s);
        }}
        onBlur={() => setText(value)}
        style={{ fontFamily: `"${value}"` }}
      />
      <datalist id={id}>
        {fonts.map((f) => (
          <option key={f} value={f} />
        ))}
      </datalist>
    </div>
  );
}

function ColorRow({ theme, k, label, value, isDefault }: { theme: ThemeId; k: keyof Palette; label: string; value: string; isDefault: boolean }) {
  const [anchor, setAnchor] = useState<DOMRect | null>(null);
  const [text, setText] = useState(value);
  useEffect(() => setText(value), [value]);
  const set = (hex: string) =>
    updateSettings((s) => ({ themeOverrides: { ...s.themeOverrides, [theme]: { ...s.themeOverrides[theme], [k]: hex } } }));
  const valid = HEX_RE.test(text);
  return (
    <div className="setting-row color-row">
      <button className="swatch-btn" aria-label={`Wybierz kolor: ${label}`} onClick={(e) => setAnchor(e.currentTarget.getBoundingClientRect())}>
        <span style={{ background: value }} />
      </button>
      <span className="name">
        {label} {!isDefault && <span className="modified">●</span>}
      </span>
      <input
        className={`input hex${valid ? "" : " invalid"}`}
        value={text}
        spellCheck={false}
        aria-label={`${label} – HEX`}
        onChange={(e) => {
          const t = e.target.value.trim();
          setText(t);
          if (HEX_RE.test(t)) set(t.toUpperCase());
        }}
        onBlur={() => setText(value)}
      />
      {anchor && <ColorPicker value={value} anchor={anchor} alpha={k === "syncHighlight"} onChange={set} onClose={() => setAnchor(null)} />}
    </div>
  );
}

export function SettingsDialog() {
  const open = useApp((s) => s.settingsOpen);
  const settings = useApp((s) => s.settings);
  const [page, setPage] = useState<"look" | "colors" | "fonts" | "editor">("look");
  const [colorTheme, setColorTheme] = useState<ThemeId>(settings.theme);
  const [systemFonts, setSystemFonts] = useState<string[]>([]);
  useEffect(() => {
    if (open && !systemFonts.length) void api.listSystemFonts().then(setSystemFonts).catch(() => {});
    if (open) setColorTheme(getApp().settings.theme);
  }, [open]);
  const fonts = useMemo(() => [...BUNDLED_FONTS, ...systemFonts.filter((f) => !BUNDLED_FONTS.includes(f))], [systemFonts]);
  if (!open) return null;
  const close = () => setApp({ settingsOpen: false });
  const pal = effectivePalette(colorTheme, settings.themeOverrides[colorTheme]);
  const setFont = (patch: Partial<Fonts>) => updateSettings((s) => ({ fonts: { ...s.fonts, ...patch } }));
  const l = settings.layout;
  return (
    <Modal onCancel={close} wide label="Ustawienia">
      <div className="dialog-title">
        Ustawienia
        <button className="tool" onClick={close} aria-label="Zamknij">
          <X size={16} />
        </button>
      </div>
      <div className="settings">
        <nav className="settings-nav">
          {(
            [
              ["look", "Wygląd"],
              ["colors", "Kolory"],
              ["fonts", "Czcionki"],
              ["editor", "Edytor i aplikacja"],
            ] as const
          ).map(([id, name]) => (
            <button key={id} className={page === id ? "active" : ""} onClick={() => setPage(id)}>
              {name}
            </button>
          ))}
        </nav>
        <div className="settings-page">
          {page === "look" && (
            <>
              <h3>Motyw</h3>
              {(Object.keys(THEME_NAMES) as ThemeId[]).map((t) => (
                <label className="setting-row" key={t}>
                  <input type="radio" name="theme" className="check" checked={settings.theme === t} onChange={() => updateSettings(() => ({ theme: t }))} />
                  <span className="name">{THEME_NAMES[t]}</span>
                  <span style={{ display: "flex", gap: 3 }}>
                    {(["uiBg", "sidebarBg", "editorBg", "previewBg", "accent"] as const).map((k) => (
                      <span key={k} style={{ width: 18, height: 18, borderRadius: 3, border: "1px solid var(--border)", background: effectivePalette(t, settings.themeOverrides[t])[k] }} />
                    ))}
                  </span>
                </label>
              ))}
              <h3>Panele</h3>
              <Toggle label="Panel boczny" checked={l.sidebar} onChange={(v) => updateSettings((s) => ({ layout: { ...s.layout, sidebar: v } }))} />
              <Toggle label="Struktura dokumentu" checked={l.outline} onChange={(v) => updateSettings((s) => ({ layout: { ...s.layout, outline: v } }))} />
              <Toggle label="Edytor" checked={l.editor} onChange={(v) => updateSettings((s) => ({ layout: { ...s.layout, editor: v || !s.layout.preview } }))} />
              <Toggle label="Podgląd" checked={l.preview} onChange={(v) => updateSettings((s) => ({ layout: { ...s.layout, preview: v || !s.layout.editor } }))} />
            </>
          )}
          {page === "colors" && (
            <>
              <div className="setting-row" style={{ marginTop: 8 }}>
                <span className="name">Edytowany motyw</span>
                <select className="input" value={colorTheme} onChange={(e) => setColorTheme(e.target.value as ThemeId)}>
                  {(Object.keys(THEME_NAMES) as ThemeId[]).map((t) => (
                    <option key={t} value={t}>
                      {THEME_NAMES[t]}
                      {t === settings.theme ? " (aktywny)" : ""}
                    </option>
                  ))}
                </select>
                <button
                  className="btn"
                  onClick={() => updateSettings((s) => ({ themeOverrides: { ...s.themeOverrides, [colorTheme]: {} } }))}
                  disabled={Object.keys(settings.themeOverrides[colorTheme]).length === 0}
                >
                  Przywróć domyślne kolory motywu
                </button>
              </div>
              {colorTheme !== settings.theme && (
                <div className="setting-row" style={{ color: "var(--text-muted)" }}>
                  Zmiany dotyczą motywu {THEME_NAMES[colorTheme]}, który nie jest obecnie aktywny.
                </div>
              )}
              {COLOR_GROUPS.map((g) => (
                <div key={g.title}>
                  <h3>{g.title}</h3>
                  <div className="color-grid">
                    {g.fields.map((f) => (
                      <ColorRow key={f.key} theme={colorTheme} k={f.key} label={f.label} value={pal[f.key]} isDefault={pal[f.key].toUpperCase() === DEFAULT_PALETTES[colorTheme][f.key].toUpperCase()} />
                    ))}
                  </div>
                </div>
              ))}
            </>
          )}
          {page === "fonts" && (
            <>
              <h3>Interfejs</h3>
              <FontField label="Czcionka interfejsu" value={settings.fonts.ui} fonts={fonts} onChange={(v) => setFont({ ui: v })} />
              <NumberField label="Rozmiar" value={settings.fonts.uiSize} min={LIMITS.uiSize[0]} max={LIMITS.uiSize[1]} step={1} unit="px" onChange={(v) => setFont({ uiSize: v })} />
              <h3>Edytor</h3>
              <FontField label="Czcionka edytora" value={settings.fonts.editor} fonts={fonts} onChange={(v) => setFont({ editor: v })} />
              <NumberField label="Rozmiar" value={settings.fonts.editorSize} min={LIMITS.editorSize[0]} max={LIMITS.editorSize[1]} step={1} unit="px" onChange={(v) => setFont({ editorSize: v })} />
              <NumberField label="Wysokość wiersza" value={settings.fonts.editorLineHeight} min={LIMITS.editorLineHeight[0]} max={LIMITS.editorLineHeight[1]} step={0.05} onChange={(v) => setFont({ editorLineHeight: v })} />
              <h3>Podgląd</h3>
              <FontField label="Czcionka podglądu" value={settings.fonts.preview} fonts={fonts} onChange={(v) => setFont({ preview: v })} />
              <NumberField label="Rozmiar" value={settings.fonts.previewSize} min={LIMITS.previewSize[0]} max={LIMITS.previewSize[1]} step={1} unit="px" onChange={(v) => setFont({ previewSize: v })} />
              <NumberField label="Wysokość wiersza" value={settings.fonts.previewLineHeight} min={LIMITS.previewLineHeight[0]} max={LIMITS.previewLineHeight[1]} step={0.05} onChange={(v) => setFont({ previewLineHeight: v })} />
              <div className="setting-row" style={{ marginTop: 10 }}>
                <span className="name" />
                <button className="btn" onClick={() => updateSettings(() => ({ fonts: DEFAULT_SETTINGS.fonts }))}>
                  Przywróć domyślne czcionki
                </button>
              </div>
            </>
          )}
          {page === "editor" && (
            <>
              <h3>Edytor</h3>
              <Toggle label="Zawijanie wierszy" checked={settings.editor.wrap} onChange={(v) => updateSettings((s) => ({ editor: { ...s.editor, wrap: v } }))} />
              <Toggle label="Numery wierszy" checked={settings.editor.lineNumbers} onChange={(v) => updateSettings((s) => ({ editor: { ...s.editor, lineNumbers: v } }))} />
              <h3>Synchronizacja</h3>
              <Toggle label="Synchronizacja przewijania edytora i podglądu" checked={settings.sync.scroll} onChange={(v) => updateSettings((s) => ({ sync: { ...s.sync, scroll: v } }))} />
              <Toggle label="Synchronizacja zaznaczenia edytora i podglądu" checked={settings.sync.selection} onChange={(v) => updateSettings((s) => ({ sync: { ...s.sync, selection: v } }))} />
              <h3>Aplikacja</h3>
              <Toggle label="Przywracaj ostatnią sesję przy uruchomieniu" checked={settings.restoreSession} onChange={(v) => updateSettings(() => ({ restoreSession: v }))} />
            </>
          )}
        </div>
      </div>
    </Modal>
  );
}

// ---------------------------------------------------------------- Shortcuts / About

export function ShortcutsDialog() {
  const open = useApp((s) => s.shortcutsOpen);
  if (!open) return null;
  const close = () => setApp({ shortcutsOpen: false });
  const rows = Object.values(commands).filter((c) => c.shortcut);
  return (
    <Modal onCancel={close} label="Skróty klawiaturowe">
      <div className="dialog-title">
        Skróty klawiaturowe
        <button className="tool" onClick={close} aria-label="Zamknij">
          <X size={16} />
        </button>
      </div>
      <div className="dialog-body" style={{ whiteSpace: "normal" }}>
        <table className="shortcut-table">
          <tbody>
            {rows.map((c) => (
              <tr key={c.label}>
                <td>{c.label}</td>
                <td>{c.shortcut}</td>
              </tr>
            ))}
            <tr>
              <td>Kontynuacja listy / zakończenie pustej listy</td>
              <td>Enter</td>
            </tr>
            <tr>
              <td>Wcięcie / zmniejszenie wcięcia</td>
              <td>Tab / Shift+Tab</td>
            </tr>
            <tr>
              <td>Menu aplikacji</td>
              <td>F10, Alt+P/E/F/W/O</td>
            </tr>
          </tbody>
        </table>
      </div>
    </Modal>
  );
}

export function AboutDialog() {
  const open = useApp((s) => s.aboutOpen);
  const [info, setInfo] = useState<{ version: string; dataDir: string } | null>(null);
  useEffect(() => {
    if (open) void api.appInfo().then(setInfo).catch(() => {});
  }, [open]);
  if (!open) return null;
  const close = () => setApp({ aboutOpen: false });
  return (
    <Modal onCancel={close} label="O programie">
      <div className="dialog-title">Markdown editor by Paweł Kowalczuk</div>
      <div className="dialog-body">
        {`Wersja ${info?.version ?? "1.0.0"}\n\nLokalny edytor plików Markdown z podglądem na żywo i dwukierunkową synchronizacją zaznaczenia oraz przewijania. Działa bez połączenia z internetem.\n\nDane aplikacji (ustawienia, sesja, kopie robocze):\n${info?.dataDir ?? ""}\n\nWykorzystane biblioteki open source i fonty (Inter, JetBrains Mono – SIL Open Font License) opisano w pliku THIRD_PARTY_LICENSES.md.`}
      </div>
      <div className="dialog-buttons">
        <button className="btn primary" onClick={close}>
          OK
        </button>
      </div>
    </Modal>
  );
}

// ---------------------------------------------------------------- Recovery

export function RecoveryDialog() {
  const open = useApp((s) => s.recoveryOpen);
  const entries = useApp((s) => (s).recoveryEntries as RecoveryChoice[] | undefined);
  const [selected, setSelected] = useState<Set<string>>(new Set());
  useEffect(() => {
    if (open && entries) setSelected(new Set(entries.map((e) => e.entry.id)));
  }, [open, entries]);
  if (!open || !entries) return null;
  const later = () => setApp({ recoveryOpen: false });
  return (
    <Modal onCancel={later} wide label="Odzyskiwanie dokumentów">
      <div className="dialog-title">Odzyskiwanie niezapisanych dokumentów</div>
      <div className="dialog-body" style={{ whiteSpace: "normal" }}>
        <p style={{ marginTop: 0 }}>Poprzednia sesja zakończyła się, gdy poniższe dokumenty miały niezapisane zmiany. Przywrócone dokumenty otworzą się jako niezapisane – oryginalne pliki nie zostaną zmienione.</p>
        {entries.map(({ entry, status }) => (
          <label key={entry.id} className="setting-row" style={{ alignItems: "flex-start", padding: "4px 0" }}>
            <input
              type="checkbox"
              className="check"
              style={{ marginTop: 3 }}
              checked={selected.has(entry.id)}
              onChange={(e) => {
                const n = new Set(selected);
                if (e.target.checked) n.add(entry.id);
                else n.delete(entry.id);
                setSelected(n);
              }}
            />
            <span className="name">
              <strong>{entry.name}</strong>
              <span style={{ color: "var(--text-muted)", display: "block", fontSize: 12 }}>
                {entry.path ?? "Dokument nigdy nie był zapisany"} · kopia z {new Date(entry.savedAt).toLocaleString("pl-PL")}
                {status === "changed" && " · plik na dysku zmienił się od czasu utworzenia kopii"}
                {status === "missing" && " · oryginalny plik nie istnieje"}
              </span>
            </span>
          </label>
        ))}
      </div>
      <div className="dialog-buttons">
        <button className="btn primary" disabled={selected.size === 0} onClick={() => restoreRecovered(entries.filter((e) => selected.has(e.entry.id)), entries.filter((e) => !selected.has(e.entry.id)))}>
          Przywróć zaznaczone
        </button>
        <button className="btn danger" onClick={() => discardRecovered(entries)}>
          Odrzuć wszystkie
        </button>
        <button className="btn" onClick={later}>
          Zdecyduj później
        </button>
      </div>
    </Modal>
  );
}
