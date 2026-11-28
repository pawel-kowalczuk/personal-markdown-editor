import { useEffect, useMemo, useState } from "react";
import { X } from "lucide-react";
import { Modal } from "./Common";
import { ColorPicker } from "./ColorPicker";
import { confirmDialog, getApp, promptDialog, setApp, toast, useApp } from "../state/store";
import { applyCodeBlock, commands } from "../app/commands";
import { updateSettings } from "../app/persist";
import { getView } from "../docs/runtime";
import { insertLink, linkContext } from "../editor/commands";
import { BUILTIN_THEMES, COLOR_GROUPS, DEFAULT_PALETTES, HEX_RE, isBuiltinTheme, samePalette, type Palette, type ThemeId } from "../settings/themes";
import { BUNDLED_FONTS, DEFAULT_SETTINGS, EDITOR_BUNDLED_FONTS, LIMITS, sanitizeFontName, themeList, themeName, themePalette, type Fonts } from "../settings/settings";
import { displayKeys } from "../app/platform";
import {
  deleteTheme,
  discardDraft,
  editedPalette,
  isDraftDirty,
  renameTheme,
  resetDraftToDefaults,
  resolveUnsavedTheme,
  saveAsNewTheme,
  saveDraft,
  setDraftColor,
  switchTheme,
  validateThemeName,
} from "../settings/themeEditor";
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

/** Font picker: a real list (bundled fonts first, then installed system fonts). */
function FontField({ label, value, bundled, system, onChange }: { label: string; value: string; bundled: string[]; system: string[]; onChange: (v: string) => void }) {
  const known = bundled.includes(value) || system.includes(value);
  return (
    <div className="setting-row">
      <span className="name">{label}</span>
      <select className="input font" value={value} aria-label={label} onChange={(e) => onChange(sanitizeFontName(e.target.value, value))} style={{ fontFamily: `"${value}"` }}>
        <optgroup label="Dołączone do aplikacji">
          {bundled.map((f) => (
            <option key={f} value={f}>
              {f}
            </option>
          ))}
        </optgroup>
        {system.length > 0 && (
          <optgroup label="Zainstalowane w systemie">
            {system.map((f) => (
              <option key={f} value={f}>
                {f}
              </option>
            ))}
          </optgroup>
        )}
        {!known && <option value={value}>{value}</option>}
      </select>
    </div>
  );
}

function ColorRow({ themeId, k, label, hint, value, isDefault }: { themeId: string; k: keyof Palette; label: string; hint: string; value: string; isDefault: boolean }) {
  const [anchor, setAnchor] = useState<DOMRect | null>(null);
  const [text, setText] = useState(value);
  useEffect(() => setText(value), [value]);
  const set = (hex: string) => setDraftColor(themeId, k, hex);
  const valid = HEX_RE.test(text);
  return (
    <div className="setting-row color-row">
      <button className="swatch-btn" aria-label={`Wybierz kolor: ${label}`} onClick={(e) => setAnchor(e.currentTarget.getBoundingClientRect())}>
        <span style={{ background: value }} />
      </button>
      <span className="name">
        <span className="color-label" data-tip={hint} data-tip-wrap="">
          {label}
        </span>{" "}
        {!isDefault && <span className="modified" data-tip="Kolor różni się od motywu bazowego">●</span>}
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

function ThemeSwatches({ palette }: { palette: Palette }) {
  return (
    <span style={{ display: "flex", gap: 3 }}>
      {(["uiBg", "sidebarBg", "editorBg", "previewBg", "accent"] as const).map((k) => (
        <span key={k} style={{ width: 18, height: 18, borderRadius: 3, border: "1px solid var(--border)", background: palette[k] }} />
      ))}
    </span>
  );
}

function ColorsPage({ colorTheme, setColorTheme }: { colorTheme: string; setColorTheme: (id: string) => void }) {
  const settings = useApp((s) => s.settings);
  useApp((s) => s.themeDraft);
  const builtin = isBuiltinTheme(colorTheme);
  const custom = settings.customThemes.find((t) => t.id === colorTheme);
  const baseId: ThemeId = builtin ? (colorTheme as ThemeId) : custom?.base ?? "deepDark";
  const pal = editedPalette(colorTheme);
  const dirty = isDraftDirty();
  const atDefaults = builtin && samePalette(pal, DEFAULT_PALETTES[colorTheme as ThemeId]);
  const name = themeName(settings, colorTheme);

  const chooseTheme = async (id: string) => {
    if (id === colorTheme) return;
    if (await resolveUnsavedTheme("Co zrobić przed przejściem do edycji innego motywu?")) setColorTheme(id);
  };
  const saveAsNew = async () => {
    const n = await promptDialog("Zapisz jako nowy motyw", `Nazwa nowego motywu (na podstawie „${name}”):`, `${name} – kopia`, (v) => validateThemeName(v), "Zapisz motyw");
    if (n === null) return;
    const id = saveAsNewTheme(colorTheme, n);
    setColorTheme(id);
    toast(`Zapisano motyw „${n.trim()}”.`, "success");
  };
  const rename = async () => {
    if (!custom) return;
    const n = await promptDialog("Zmień nazwę motywu", "Nowa nazwa motywu:", custom.name, (v) => validateThemeName(v, custom.id), "Zmień nazwę");
    if (n !== null) renameTheme(custom.id, n);
  };
  const remove = async () => {
    if (!custom) return;
    const ok = await confirmDialog("Usunąć motyw?", `Motyw „${custom.name}” zostanie trwale usunięty.${settings.theme === custom.id ? ` Aktywnym motywem stanie się „${BUILTIN_THEMES[custom.base]}”.` : ""}`, "Usuń motyw", true);
    if (!ok) return;
    deleteTheme(custom.id);
    setColorTheme(getApp().settings.theme);
  };

  return (
    <>
      <div className="setting-row" style={{ marginTop: 8 }}>
        <span className="name">Edytowany motyw</span>
        <select className="input theme-select" value={colorTheme} aria-label="Edytowany motyw" onChange={(e) => void chooseTheme(e.target.value)}>
          {themeList(settings).map((t) => (
            <option key={t.id} value={t.id}>
              {t.name}
              {t.builtin ? " (wbudowany)" : ""}
              {t.id === settings.theme ? " – aktywny" : ""}
            </option>
          ))}
        </select>
      </div>
      <div className="theme-actions">
        <button className="btn primary" disabled={!dirty} onClick={saveDraft} data-action="save-theme">
          Zapisz zmiany
        </button>
        <button className="btn" disabled={!dirty} onClick={discardDraft} data-action="discard-theme">
          Odrzuć zmiany
        </button>
        <button className="btn" onClick={() => void saveAsNew()} data-action="save-as-theme">
          Zapisz jako nowy motyw…
        </button>
        <span className="theme-actions-sep" />
        {builtin ? (
          <button className="btn" disabled={atDefaults} onClick={() => resetDraftToDefaults(colorTheme as ThemeId)} data-action="reset-theme" title="Wstawia domyślne kolory motywu – zapisz je przyciskiem „Zapisz zmiany”">
            Przywróć domyślne kolory
          </button>
        ) : (
          <>
            <button className="btn" onClick={() => void rename()} data-action="rename-theme">
              Zmień nazwę…
            </button>
            <button className="btn danger" onClick={() => void remove()} data-action="delete-theme">
              Usuń motyw…
            </button>
          </>
        )}
      </div>
      <div className="theme-status">
        {dirty ? <span className="dirty">● Niezapisane zmiany kolorów motywu „{name}”</span> : <span>Zmiany kolorów są zapisywane dopiero po kliknięciu „Zapisz zmiany”.</span>}
        {colorTheme !== settings.theme && (
          <span>
            {" "}
            Motyw nie jest aktywny – zmiany nie są widoczne na żywo.{" "}
            <button className="linkish" onClick={() => void switchTheme(colorTheme)}>
              Ustaw jako aktywny
            </button>
          </span>
        )}
      </div>
      {COLOR_GROUPS.map((g) => (
        <div key={g.title} className="color-group">
          <h3>
            <span className="color-label" data-tip={g.hint} data-tip-wrap="">
              {g.title}
            </span>
          </h3>
          <div className="color-grid">
            {g.fields.map((f) => (
              <ColorRow key={f.key} themeId={colorTheme} k={f.key} label={f.label} hint={f.hint} value={pal[f.key]} isDefault={pal[f.key].toUpperCase() === DEFAULT_PALETTES[baseId][f.key].toUpperCase()} />
            ))}
          </div>
        </div>
      ))}
    </>
  );
}

export function SettingsDialog() {
  const open = useApp((s) => s.settingsOpen);
  const settings = useApp((s) => s.settings);
  const [page, setPage] = useState<"look" | "colors" | "fonts" | "editor">("look");
  const [colorTheme, setColorTheme] = useState<string>(settings.theme);
  const [systemFonts, setSystemFonts] = useState<string[]>([]);
  // On every opening the first layout (before paint) renders the tallest page ("Kolory") so the
  // dialog can be centred on it; then the selected page is shown with the top edge unchanged.
  const [measuring, setMeasuring] = useState(true);
  useEffect(() => {
    if (!open) setMeasuring(true);
  }, [open]);
  useEffect(() => {
    if (open && !systemFonts.length) void api.listSystemFonts().then(setSystemFonts).catch(() => {});
    if (open) setColorTheme(getApp().settings.theme);
  }, [open]);
  const system = useMemo(() => systemFonts.filter((f) => !BUNDLED_FONTS.includes(f)), [systemFonts]);
  if (!open) return null;
  // Leaving the settings with unsaved colour changes asks Zapisz / Odrzuć / Anuluj.
  const close = async () => {
    if (await resolveUnsavedTheme("Co zrobić przed zamknięciem ustawień?")) setApp({ settingsOpen: false });
  };
  const setFont = (patch: Partial<Fonts>) => updateSettings((s) => ({ fonts: { ...s.fonts, ...patch } }));
  const l = settings.layout;
  const shownPage = measuring ? "colors" : page;
  return (
    <Modal onCancel={() => void close()} xwide movable onMeasured={() => setMeasuring(false)} onRemeasure={() => setMeasuring(true)} label="Ustawienia">
      <div className="dialog-title">
        Ustawienia
        <button className="tool" onClick={() => void close()} aria-label="Zamknij">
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
          {shownPage === "look" && (
            <>
              <h3>Motyw</h3>
              {themeList(settings).map((t) => (
                <label className="setting-row" key={t.id}>
                  <input type="radio" name="theme" className="check" checked={settings.theme === t.id} onChange={() => void switchTheme(t.id)} />
                  <span className="name">
                    {t.name}
                    {!t.builtin && <span className="theme-kind"> własny</span>}
                  </span>
                  <ThemeSwatches palette={themePalette(settings, t.id)} />
                </label>
              ))}
              <div className="setting-row">
                <span className="name" />
                <button
                  className="btn"
                  onClick={() => {
                    setColorTheme(settings.theme);
                    setPage("colors");
                  }}
                >
                  Edytuj kolory motywu…
                </button>
              </div>
              <h3>Panele</h3>
              <Toggle label="Panel boczny" checked={l.sidebar} onChange={(v) => updateSettings((s) => ({ layout: { ...s.layout, sidebar: v } }))} />
              <Toggle label="Struktura dokumentu" checked={l.outline} onChange={(v) => updateSettings((s) => ({ layout: { ...s.layout, outline: v } }))} />
              <Toggle label="Edytor" checked={l.editor} onChange={(v) => updateSettings((s) => ({ layout: { ...s.layout, editor: v || !s.layout.preview } }))} />
              <Toggle label="Podgląd" checked={l.preview} onChange={(v) => updateSettings((s) => ({ layout: { ...s.layout, preview: v || !s.layout.editor } }))} />
            </>
          )}
          {shownPage === "colors" && <ColorsPage colorTheme={colorTheme} setColorTheme={setColorTheme} />}
          {shownPage === "fonts" && (
            <>
              <h3>Interfejs</h3>
              <FontField label="Czcionka interfejsu" value={settings.fonts.ui} bundled={BUNDLED_FONTS} system={system} onChange={(v) => setFont({ ui: v })} />
              <NumberField label="Rozmiar" value={settings.fonts.uiSize} min={LIMITS.uiSize[0]} max={LIMITS.uiSize[1]} step={1} unit="px" onChange={(v) => setFont({ uiSize: v })} />
              <h3>Edytor</h3>
              <FontField label="Czcionka edytora" value={settings.fonts.editor} bundled={EDITOR_BUNDLED_FONTS} system={system} onChange={(v) => setFont({ editor: v })} />
              <NumberField label="Rozmiar" value={settings.fonts.editorSize} min={LIMITS.editorSize[0]} max={LIMITS.editorSize[1]} step={1} unit="px" onChange={(v) => setFont({ editorSize: v })} />
              <NumberField label="Wysokość wiersza" value={settings.fonts.editorLineHeight} min={LIMITS.editorLineHeight[0]} max={LIMITS.editorLineHeight[1]} step={0.05} onChange={(v) => setFont({ editorLineHeight: v })} />
              <h3>Podgląd</h3>
              <FontField label="Czcionka podglądu" value={settings.fonts.preview} bundled={BUNDLED_FONTS} system={system} onChange={(v) => setFont({ preview: v })} />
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
          {shownPage === "editor" && (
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
                <td>{displayKeys(c.shortcut!)}</td>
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
