import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  ChevronDown,
  ChevronRight,
  File,
  FileText,
  Folder,
  FolderOpen,
  FilePlus2,
  FolderPlus,
  RefreshCw,
  ChevronsDownUp,
  ArrowUpFromLine,
  X,
  Link as LinkIcon,
  EyeOff,
} from "lucide-react";
import { writeText } from "@tauri-apps/plugin-clipboard-manager";
import { revealItemInDir } from "@tauri-apps/plugin-opener";
import { api, errorMessage, isFsError, type Entry } from "../lib/api";
import { confirmDialog, getApp, messageDialog, promptDialog, setApp, toast, useApp } from "../state/store";
import { applyPathRename, checkAllDocs, openFile, openFolder, openFolderDialog, pathKey } from "../docs/documents";
import { basename, dirname, pathSep } from "../markdown/urls";
import { updateSettings, setExpandedProvider, scheduleSessionSave } from "../app/persist";
import { useContextMenu, type MenuEntry } from "./Menu";
import { Splitter } from "./Common";
import { revealHeading } from "../app/nav";
import { REVEAL_LABEL } from "../app/platform";

const ROW_H = 22;
const MD_EXT = /\.(md|markdown|mdown|mkd|mdx)$/i;

function validateName(v: string): string | null {
  const s = v.trim();
  if (!s) return "Podaj nazwę.";
  if (/[<>:"/\\|?*\u0000-\u001f]/.test(s)) return 'Nazwa nie może zawierać znaków: < > : " / \\ | ? *';
  if (/[ .]$/.test(s)) return "Nazwa nie może kończyć się spacją ani kropką.";
  return null;
}

// Expanded folders are kept at module level so the session can store them.
const expanded = new Map<string, string>();
setExpandedProvider(() => [...expanded.values()]);
export function restoreExpanded(paths: string[]): void {
  for (const p of paths) expanded.set(pathKey(p)!, p);
}

interface Row {
  entry: Entry;
  depth: number;
}

function FileTree({ root }: { root: string }) {
  const [children, setChildren] = useState<Map<string, Entry[]>>(new Map());
  const [, force] = useState(0);
  const [selected, setSelected] = useState<string | null>(null);
  const [scroll, setScroll] = useState({ top: 0, height: 400 });
  const [query, setQuery] = useState("");
  const [results, setResults] = useState<Entry[] | null>(null);
  const [searching, setSearching] = useState(false);
  const treeRef = useRef<HTMLDivElement>(null);
  const ctx = useContextMenu();
  const docs = useApp((s) => s.docs);
  const treeTick = useApp((s) => s.treeTick);
  const openKeys = useMemo(() => new Set(docs.map((d) => pathKey(d.path))), [docs]);
  const loading = useRef(new Set<string>());

  const load = useCallback(async (dir: string) => {
    const k = pathKey(dir)!;
    if (loading.current.has(k)) return;
    loading.current.add(k);
    try {
      const list = await api.listDir(dir);
      setChildren((m) => new Map(m).set(k, list));
    } catch {
      setChildren((m) => new Map(m).set(k, []));
    } finally {
      loading.current.delete(k);
    }
  }, []);

  // Initial load and reload when the workspace changes.
  useEffect(() => {
    setChildren(new Map());
    setSelected(null);
    void load(root);
    for (const p of expanded.values()) if (pathKey(p)!.startsWith(pathKey(root)! + pathSep(root))) void load(p);
  }, [root, load]);

  // External changes: reload affected (loaded) folders.
  useEffect(() => {
    if (treeTick === 0) return;
    const dirs = pendingDirs.splice(0);
    const loaded = children;
    const reload = new Set<string>();
    for (const d of dirs) {
      const k = pathKey(d)!;
      if (loaded.has(k)) reload.add(d);
    }
    for (const d of reload) void load(d);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [treeTick]);

  const rows = useMemo(() => {
    const out: Row[] = [];
    const walk = (dir: string, depth: number) => {
      const list = children.get(pathKey(dir)!);
      if (!list) return;
      for (const e of list) {
        out.push({ entry: e, depth });
        if (e.isDir && expanded.has(pathKey(e.path)!)) walk(e.path, depth + 1);
      }
    };
    walk(root, 0);
    return out;
  }, [children, root]);

  useEffect(() => {
    const el = treeRef.current;
    if (!el) return;
    const ro = new ResizeObserver(() => setScroll({ top: el.scrollTop, height: el.clientHeight }));
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  // File name search (debounced, runs in Rust off the UI thread).
  useEffect(() => {
    if (!query.trim()) {
      setResults(null);
      return;
    }
    setSearching(true);
    const t = setTimeout(async () => {
      const r = await api.searchFiles(root, query.trim(), 500);
      setResults(r);
      setSearching(false);
    }, 220);
    return () => clearTimeout(t);
  }, [query, root]);

  const toggle = (e: Entry, open?: boolean) => {
    const k = pathKey(e.path)!;
    const isOpen = expanded.has(k);
    if (open === undefined ? isOpen : !open) {
      expanded.delete(k);
    } else {
      expanded.set(k, e.path);
      if (!children.has(k)) void load(e.path);
    }
    scheduleSessionSave();
    setChildren((m) => new Map(m));
    force((n) => n + 1);
  };

  const activateEntry = (e: Entry) => {
    if (e.isDir) toggle(e);
    else void openFile(e.path);
  };

  const targetDir = (e: Entry | null): string => (e ? (e.isDir ? e.path : dirname(e.path)) : root);

  const newFile = async (e: Entry | null) => {
    const dir = targetDir(e);
    const name = await promptDialog("Nowy plik", `Nazwa pliku w folderze ${basename(dir)}:`, "nowy.md", validateName, "Utwórz");
    if (!name) return;
    try {
      const p = await api.createFile(dir, name.trim());
      if (dir !== root) expanded.set(pathKey(dir)!, dir);
      await load(dir);
      setSelected(p);
      await openFile(p);
    } catch (err) {
      await messageDialog("Nie można utworzyć pliku", errorMessage(err));
    }
  };

  const newFolder = async (e: Entry | null) => {
    const dir = targetDir(e);
    const name = await promptDialog("Nowy folder", `Nazwa folderu w ${basename(dir)}:`, "nowy folder", validateName, "Utwórz");
    if (!name) return;
    try {
      const p = await api.createDir(dir, name.trim());
      if (dir !== root) expanded.set(pathKey(dir)!, dir);
      await load(dir);
      setSelected(p);
    } catch (err) {
      await messageDialog("Nie można utworzyć folderu", errorMessage(err));
    }
  };

  const rename = async (e: Entry) => {
    const name = await promptDialog(e.isDir ? "Zmień nazwę folderu" : "Zmień nazwę pliku", "Nowa nazwa:", e.name, validateName, "Zmień nazwę");
    if (!name || name.trim() === e.name) return;
    try {
      const np = await api.renamePath(e.path, name.trim());
      const k = pathKey(e.path)!;
      if (expanded.has(k)) {
        expanded.delete(k);
        expanded.set(pathKey(np)!, np);
      }
      applyPathRename(e.path, np);
      await load(dirname(e.path));
      setSelected(np);
    } catch (err) {
      await messageDialog("Nie można zmienić nazwy", errorMessage(err));
    }
  };

  const remove = async (e: Entry) => {
    const ok = await confirmDialog(
      e.isDir ? "Usunąć folder?" : "Usunąć plik?",
      `${e.isDir ? "Folder" : "Plik"} „${e.name}”${e.isDir ? " wraz z zawartością" : ""} zostanie przeniesiony do Kosza.`,
      "Przenieś do Kosza",
      true,
    );
    if (!ok) return;
    try {
      await api.deleteToTrash(e.path);
    } catch (err) {
      if (isFsError(err) && err.kind === "trash") {
        const perm = await confirmDialog(
          "Kosz jest niedostępny",
          `Nie można przenieść „${e.name}” do Kosza (${err.message}).\n\nCzy usunąć ${e.isDir ? "folder" : "plik"} TRWALE? Tej operacji nie można cofnąć.`,
          "Usuń trwale",
          true,
        );
        if (!perm) return;
        try {
          await api.deletePermanently(e.path);
        } catch (err2) {
          await messageDialog("Nie można usunąć", errorMessage(err2));
          return;
        }
      } else {
        await messageDialog("Nie można usunąć", errorMessage(err));
        return;
      }
    }
    await load(dirname(e.path));
    void checkAllDocs();
  };

  const entryMenu = (e: Entry | null): MenuEntry[] => {
    const items: MenuEntry[] = [];
    if (e && !e.isDir) items.push({ type: "action", label: "Otwórz", run: () => openFile(e.path) }, { type: "sep" });
    items.push({ type: "action", label: "Nowy plik…", run: () => newFile(e) }, { type: "action", label: "Nowy folder…", run: () => newFolder(e) });
    if (e) {
      items.push({ type: "sep" });
      if (e.isDir) items.push({ type: "action", label: "Otwórz jako folder główny", run: () => openFolder(e.path) });
      items.push(
        { type: "action", label: "Zmień nazwę…", shortcut: "F2", run: () => rename(e) },
        { type: "action", label: "Usuń…", shortcut: "Delete", run: () => remove(e), danger: true },
        { type: "sep" },
        { type: "action", label: "Kopiuj pełną ścieżkę", run: () => writeText(e.path).then(() => toast("Skopiowano ścieżkę.")) },
        { type: "action", label: REVEAL_LABEL, run: () => revealItemInDir(e.path) },
      );
    } else {
      items.push(
        { type: "sep" },
        { type: "action", label: "Odśwież", run: () => load(root) },
        { type: "action", label: "Kopiuj pełną ścieżkę", run: () => writeText(root) },
        { type: "action", label: REVEAL_LABEL, run: () => revealItemInDir(root) },
      );
    }
    return items;
  };

  const selIndex = rows.findIndex((r) => pathKey(r.entry.path) === pathKey(selected));
  const onKeyDown = (ev: React.KeyboardEvent) => {
    const cur = rows[selIndex]?.entry;
    const move = (i: number) => {
      const r = rows[Math.max(0, Math.min(rows.length - 1, i))];
      if (!r) return;
      setSelected(r.entry.path);
      const el = treeRef.current;
      if (el) {
        const y = Math.max(0, Math.min(rows.length - 1, i)) * ROW_H;
        if (y < el.scrollTop) el.scrollTop = y;
        else if (y + ROW_H > el.scrollTop + el.clientHeight) el.scrollTop = y + ROW_H - el.clientHeight;
      }
    };
    switch (ev.key) {
      case "ArrowDown":
        move(selIndex + 1);
        break;
      case "ArrowUp":
        move(selIndex < 0 ? 0 : selIndex - 1);
        break;
      case "Home":
        move(0);
        break;
      case "End":
        move(rows.length - 1);
        break;
      case "ArrowRight":
        if (cur?.isDir) toggle(cur, true);
        break;
      case "ArrowLeft":
        if (cur?.isDir && expanded.has(pathKey(cur.path)!)) toggle(cur, false);
        else if (cur) {
          const parent = rows.findIndex((r) => pathKey(r.entry.path) === pathKey(dirname(cur.path)));
          if (parent >= 0) move(parent);
        }
        break;
      case "Enter":
        if (cur) activateEntry(cur);
        break;
      case "F2":
        if (cur) void rename(cur);
        break;
      case "Delete":
        if (cur) void remove(cur);
        break;
      default:
        return;
    }
    ev.preventDefault();
  };

  const first = Math.max(0, Math.floor(scroll.top / ROW_H) - 10);
  const last = Math.min(rows.length, Math.ceil((scroll.top + scroll.height) / ROW_H) + 10);

  return (
    <>
      <div className="side-header">
        <span className="title" title={root}>
          {basename(root) || root}
        </span>
        <button className="tool" data-tip="Nowy plik" onClick={() => newFile(rows[selIndex]?.entry ?? null)} aria-label="Nowy plik">
          <FilePlus2 size={14} />
        </button>
        <button className="tool" data-tip="Nowy folder" onClick={() => newFolder(rows[selIndex]?.entry ?? null)} aria-label="Nowy folder">
          <FolderPlus size={14} />
        </button>
        <button className="tool" data-tip="Folder nadrzędny" onClick={() => openFolder(dirname(root))} disabled={dirname(root) === root} aria-label="Folder nadrzędny">
          <ArrowUpFromLine size={14} />
        </button>
        <button
          className="tool"
          data-tip="Odśwież"
          aria-label="Odśwież"
          onClick={() => {
            void load(root);
            for (const p of expanded.values()) void load(p);
          }}
        >
          <RefreshCw size={14} />
        </button>
        <button
          className="tool"
          data-tip="Zwiń wszystko"
          aria-label="Zwiń wszystko"
          onClick={() => {
            expanded.clear();
            setChildren((m) => new Map(m));
            scheduleSessionSave();
          }}
        >
          <ChevronsDownUp size={14} />
        </button>
      </div>
      <div className="side-search">
        <input
          className="input"
          placeholder="Szukaj plików…"
          value={query}
          spellCheck={false}
          onChange={(e) => setQuery(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === "Escape") setQuery("");
          }}
          aria-label="Szukaj plików po nazwie"
        />
        {query && (
          <button className="tool clear" onClick={() => setQuery("")} aria-label="Wyczyść">
            <X size={12} />
          </button>
        )}
      </div>
      {results ? (
        <div className="tree" tabIndex={0}>
          {searching && <div className="tree-hint">Szukanie…</div>}
          {!searching && results.length === 0 && <div className="tree-hint">Brak wyników.</div>}
          {results.map((e, i) => {
            const rel = dirname(e.path).slice(root.length).replace(/^[\\/]/, "");
            return (
              <div
                key={e.path}
                className="tree-row"
                style={{ top: (searching ? 1 : 0) * 30 + i * ROW_H, paddingLeft: 8 }}
                title={e.path}
                onClick={() => {
                  if (e.isDir) {
                    let p = e.path;
                    while (pathKey(p)!.startsWith(pathKey(root)! + pathSep(root))) {
                      expanded.set(pathKey(p)!, p);
                      void load(p);
                      p = dirname(p);
                    }
                    setQuery("");
                    setSelected(e.path);
                  } else void openFile(e.path);
                }}
                onContextMenu={(ev) => ctx.open(ev, entryMenu(e))}
              >
                <span className={`ficon${MD_EXT.test(e.name) ? " is-md" : ""}`}>{e.isDir ? <Folder size={14} /> : MD_EXT.test(e.name) ? <FileText size={14} /> : <File size={14} />}</span>
                <span className="tree-name">{e.name}</span>
                <span className="search-path">{rel}</span>
              </div>
            );
          })}
          <div style={{ height: (results.length + 1) * ROW_H }} />
        </div>
      ) : (
        <div
          className="tree"
          ref={treeRef}
          tabIndex={0}
          role="tree"
          aria-label="Drzewo plików"
          onScroll={(e) => setScroll({ top: e.currentTarget.scrollTop, height: e.currentTarget.clientHeight })}
          onKeyDown={onKeyDown}
          onContextMenu={(e) => {
            if (e.target === e.currentTarget) ctx.open(e, entryMenu(null));
          }}
        >
          <div style={{ height: rows.length * ROW_H, position: "relative" }} onContextMenu={(e) => e.target === e.currentTarget && ctx.open(e, entryMenu(null))}>
            {rows.slice(first, last).map((r, i) => {
              const e = r.entry;
              const k = pathKey(e.path)!;
              const isOpen = expanded.has(k);
              const md = MD_EXT.test(e.name);
              const cls = ["tree-row"];
              if (pathKey(selected) === k) cls.push("selected");
              if (openKeys.has(k)) cls.push("open-doc");
              return (
                <div
                  key={k}
                  className={cls.join(" ")}
                  role="treeitem"
                  aria-expanded={e.isDir ? isOpen : undefined}
                  aria-selected={pathKey(selected) === k}
                  style={{ top: (first + i) * ROW_H, paddingLeft: 4 + r.depth * 14 }}
                  title={e.path}
                  onMouseDown={() => setSelected(e.path)}
                  onClick={() => (e.isDir ? toggle(e) : openFile(e.path))}
                  onContextMenu={(ev) => {
                    setSelected(e.path);
                    ctx.open(ev, entryMenu(e));
                  }}
                >
                  <span className="twisty">{e.isDir ? isOpen ? <ChevronDown size={14} /> : <ChevronRight size={14} /> : null}</span>
                  <span className={`ficon${md ? " is-md" : ""}`}>
                    {e.isDir ? isOpen ? <FolderOpen size={14} /> : <Folder size={14} /> : md ? <FileText size={14} /> : <File size={14} />}
                  </span>
                  <span className={`tree-name${!e.isDir && !md ? " dim" : ""}`}>{e.name}</span>
                  {e.isLink && (
                    <span className="ficon" title="Dowiązanie / punkt połączenia">
                      <LinkIcon size={11} />
                    </span>
                  )}
                </div>
              );
            })}
          </div>
          {children.get(pathKey(root)!)?.length === 0 && <div className="tree-hint">Folder jest pusty.</div>}
        </div>
      )}
      {ctx.node}
    </>
  );
}

/** Folders whose listing must be refreshed (filled by the fs-events handler). */
export const pendingDirs: string[] = [];

export function notifyTreeChanges(paths: string[]): void {
  for (const p of paths) {
    pendingDirs.push(dirname(p), p);
  }
  setApp((s) => ({ treeTick: s.treeTick + 1 }));
}

function NoFolder() {
  const recent = useApp((s) => s.settings.recentFolders);
  return (
    <>
      <div className="side-header">
        <span className="title">Pliki</span>
      </div>
      <div className="tree-hint">
        Nie otwarto folderu.
        <div>
          <button className="btn" onClick={openFolderDialog}>
            Otwórz folder…
          </button>
        </div>
        {recent.length > 0 && (
          <div style={{ marginTop: 14 }}>
            <div style={{ marginBottom: 4 }}>Ostatnie foldery:</div>
            {recent.slice(0, 8).map((p) => (
              <div key={p} className="outline-row" style={{ paddingLeft: 4, cursor: "pointer" }} title={p} onClick={() => openFolder(p)}>
                <span className="ficon" style={{ marginRight: 6 }}>
                  <Folder size={13} />
                </span>
                <span className="otext">{basename(p)}</span>
              </div>
            ))}
          </div>
        )}
      </div>
    </>
  );
}

function Outline() {
  const outline = useApp((s) => s.outline);
  const current = useApp((s) => s.activeHeading);
  const hasDoc = useApp((s) => s.activeId !== null);
  const [collapsed, setCollapsed] = useState<Set<string>>(new Set());
  const keys = useMemo(() => {
    const seen = new Map<string, number>();
    return outline.map((o) => {
      const base = `${o.depth}:${o.text}`;
      const n = seen.get(base) ?? 0;
      seen.set(base, n + 1);
      return `${base}:${n}`;
    });
  }, [outline]);
  const visible: { i: number; hasKids: boolean }[] = [];
  let hideBelow = Infinity;
  for (let i = 0; i < outline.length; i++) {
    const o = outline[i];
    if (o.depth <= hideBelow) hideBelow = Infinity;
    if (hideBelow !== Infinity) continue;
    const hasKids = i + 1 < outline.length && outline[i + 1].depth > o.depth;
    visible.push({ i, hasKids });
    if (hasKids && collapsed.has(keys[i])) hideBelow = o.depth;
  }
  const minDepth = outline.reduce((m, o) => Math.min(m, o.depth), 6);
  return (
    <div className="outline" role="tree" aria-label="Struktura dokumentu">
      {!hasDoc && <div className="tree-hint">Brak otwartego dokumentu.</div>}
      {hasDoc && outline.length === 0 && <div className="tree-hint">Dokument nie zawiera nagłówków.</div>}
      {visible.map(({ i, hasKids }) => {
        const o = outline[i];
        return (
          <div
            key={keys[i]}
            className={`outline-row d${o.depth}${i === current ? " current" : ""}`}
            style={{ paddingLeft: 4 + (o.depth - minDepth) * 12 }}
            role="treeitem"
            title={o.text}
            onClick={() => revealHeading(i)}
          >
            <span
              className="twisty"
              onClick={(e) => {
                e.stopPropagation();
                if (!hasKids) return;
                setCollapsed((c) => {
                  const n = new Set(c);
                  if (n.has(keys[i])) n.delete(keys[i]);
                  else n.add(keys[i]);
                  return n;
                });
              }}
            >
              {hasKids ? collapsed.has(keys[i]) ? <ChevronRight size={13} /> : <ChevronDown size={13} /> : null}
            </span>
            <span className="lvl">H{o.depth}</span>
            <span className="otext">{o.text}</span>
          </div>
        );
      })}
    </div>
  );
}

export function Sidebar() {
  const ws = useApp((s) => s.workspace);
  const layout = useApp((s) => s.settings.layout);
  const boxRef = useRef<HTMLDivElement>(null);
  const startRatio = useRef(layout.treeRatio);
  return (
    <div className="sidebar" style={{ width: layout.sidebarWidth }} ref={boxRef} onContextMenu={(e) => e.preventDefault()}>
      <div className="side-section" style={{ flex: layout.outline ? `${layout.treeRatio} 1 0` : "1 1 0" }}>
        {ws ? <FileTree key={ws} root={ws} /> : <NoFolder />}
      </div>
      {layout.outline && (
        <>
          <Splitter
            horizontal
            onDrag={(_d, pt) => {
              const r = boxRef.current?.getBoundingClientRect();
              if (!r) return;
              const ratio = (pt.y - r.top) / r.height;
              updateSettings((s) => ({ layout: { ...s.layout, treeRatio: ratio } }));
            }}
            onEnd={() => (startRatio.current = getApp().settings.layout.treeRatio)}
          />
          <div className="side-section" style={{ flex: `${1 - layout.treeRatio} 1 0`, borderTop: "1px solid var(--border)" }}>
            <div className="side-header">
              <span className="title">Struktura dokumentu</span>
              <button className="tool" data-tip="Ukryj strukturę" aria-label="Ukryj strukturę" onClick={() => updateSettings((s) => ({ layout: { ...s.layout, outline: false } }))}>
                <EyeOff size={14} />
              </button>
            </div>
            <Outline />
          </div>
        </>
      )}
    </div>
  );
}
