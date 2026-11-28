import { useCallback, useEffect, useRef, useState } from "react";
import { PopupMenu, type MenuEntry } from "./Menu";
import { useApp, setApp } from "../state/store";
import { openFile, openFolder } from "../docs/documents";
import { updateSettings } from "../app/persist";
import { themeList } from "../settings/settings";
import { switchTheme } from "../settings/themeEditor";
import { basename } from "../markdown/urls";

function recentEntries(list: string[], open: (p: string) => unknown, clear: () => void): MenuEntry[] {
  if (!list.length) return [];
  return [
    ...list.map((p) => ({ type: "action" as const, label: `${basename(p)}  —  ${p}`, run: () => open(p) })),
    { type: "sep" as const },
    { type: "action" as const, label: "Wyczyść listę", run: clear },
  ];
}

export function MenuBar() {
  const settings = useApp((s) => s.settings);
  const [open, setOpen] = useState<number | null>(null);
  const refs = useRef<(HTMLButtonElement | null)[]>([]);

  const menus: { label: string; key: string; items: MenuEntry[] }[] = [
    {
      label: "Plik",
      key: "p",
      items: [
        { type: "cmd", id: "file.new" },
        { type: "cmd", id: "file.open" },
        { type: "cmd", id: "file.openFolder" },
        {
          type: "sub",
          label: "Ostatnie pliki",
          items: recentEntries(settings.recentFiles, (p) => openFile(p), () => updateSettings(() => ({ recentFiles: [] }))),
        },
        {
          type: "sub",
          label: "Ostatnie foldery",
          items: recentEntries(settings.recentFolders, (p) => openFolder(p), () => updateSettings(() => ({ recentFolders: [] }))),
        },
        { type: "sep" },
        { type: "cmd", id: "file.save" },
        { type: "cmd", id: "file.saveAs" },
        { type: "cmd", id: "file.saveAll" },
        { type: "sep" },
        { type: "cmd", id: "file.close" },
        { type: "cmd", id: "file.closeOthers" },
        { type: "cmd", id: "file.closeAll" },
        { type: "cmd", id: "file.closeFolder" },
        { type: "sep" },
        { type: "cmd", id: "app.settings" },
        { type: "sep" },
        { type: "cmd", id: "app.quit" },
      ],
    },
    {
      label: "Edycja",
      key: "e",
      items: [
        { type: "cmd", id: "edit.undo" },
        { type: "cmd", id: "edit.redo" },
        { type: "sep" },
        { type: "cmd", id: "edit.cut" },
        { type: "cmd", id: "edit.copy" },
        { type: "cmd", id: "edit.paste" },
        { type: "cmd", id: "edit.selectAll" },
        { type: "sep" },
        { type: "cmd", id: "edit.find" },
        { type: "cmd", id: "edit.replace" },
      ],
    },
    {
      label: "Format",
      key: "f",
      items: [
        { type: "cmd", id: "fmt.bold" },
        { type: "cmd", id: "fmt.italic" },
        { type: "cmd", id: "fmt.strike" },
        { type: "cmd", id: "fmt.code" },
        { type: "sep" },
        {
          type: "sub",
          label: "Nagłówek",
          items: [1, 2, 3, 4, 5, 6].map((n) => ({ type: "cmd" as const, id: `fmt.h${n}` })),
        },
        { type: "sep" },
        { type: "cmd", id: "fmt.ul" },
        { type: "cmd", id: "fmt.ol" },
        { type: "cmd", id: "fmt.task" },
        { type: "cmd", id: "fmt.quote" },
        { type: "sep" },
        { type: "cmd", id: "fmt.codeblock" },
        { type: "cmd", id: "fmt.link" },
        { type: "cmd", id: "fmt.hr" },
      ],
    },
    {
      label: "Widok",
      key: "w",
      items: [
        { type: "cmd", id: "view.sidebar" },
        { type: "cmd", id: "view.outline" },
        { type: "cmd", id: "view.editor" },
        { type: "cmd", id: "view.preview" },
        { type: "sep" },
        { type: "cmd", id: "view.editorOnly" },
        { type: "cmd", id: "view.both" },
        { type: "cmd", id: "view.previewOnly" },
        { type: "sep" },
        { type: "cmd", id: "view.wrap" },
        { type: "cmd", id: "view.lineNumbers" },
        { type: "cmd", id: "view.syncScroll" },
        { type: "cmd", id: "view.syncSelection" },
        { type: "sep" },
        {
          type: "sub",
          label: "Motyw",
          items: themeList(settings).map((t) => ({ type: "action" as const, label: t.name, checked: settings.theme === t.id, run: () => switchTheme(t.id) })),
        },
        { type: "sep" },
        { type: "cmd", id: "app.settings" },
      ],
    },
    {
      label: "Pomoc",
      key: "o",
      items: [
        { type: "cmd", id: "help.shortcuts" },
        { type: "cmd", id: "help.about" },
      ],
    },
  ];

  const close = useCallback(() => setOpen(null), []);

  // Alt+<letter> opens a menu, F10 opens the first one.
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (useApp.getState().dialogs.length || useApp.getState().settingsOpen) return;
      if (e.key === "F10" && !e.ctrlKey && !e.shiftKey) {
        e.preventDefault();
        setOpen(0);
        return;
      }
      if (e.altKey && !e.ctrlKey && !e.shiftKey && e.key.length === 1) {
        const i = menus.findIndex((m) => m.key === e.key.toLowerCase());
        if (i >= 0) {
          e.preventDefault();
          setOpen(i);
        }
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  });

  const rect = open !== null ? refs.current[open]?.getBoundingClientRect() : null;

  return (
    <div className="menubar" role="menubar" onContextMenu={(e) => e.preventDefault()}>
      {menus.map((m, i) => (
        <button
          key={m.label}
          ref={(el) => {
            refs.current[i] = el;
          }}
          className={`menubar-item${open === i ? " open" : ""}`}
          onMouseDown={(e) => {
            e.preventDefault();
            setOpen(open === i ? null : i);
          }}
          onMouseEnter={() => open !== null && setOpen(i)}
          role="menuitem"
          aria-haspopup="true"
          tabIndex={-1}
        >
          <span style={{ textDecoration: "none" }}>{m.label}</span>
        </button>
      ))}
      <WindowTitle />
      {open !== null && rect && (
        <PopupMenu
          key={open}
          items={menus[open].items}
          x={rect.left}
          y={rect.bottom + 2}
          onClose={close}
          onNavigate={(d) => setOpen((open + d + menus.length) % menus.length)}
        />
      )}
    </div>
  );
}

function WindowTitle() {
  const doc = useApp((s) => s.docs.find((d) => d.id === s.activeId));
  const ws = useApp((s) => s.workspace);
  const text = doc ? (doc.path ?? doc.name) : ws ?? "";
  return (
    <span className="menubar-title" title={text} onDoubleClick={() => setApp({})}>
      {text}
    </span>
  );
}
