// Popup menu used by the menu bar and context menus (keyboard navigable, submenus).
import { useEffect, useLayoutEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { Check, ChevronRight } from "lucide-react";
import { commands, runCommand } from "../app/commands";
import { displayKeys } from "../app/platform";

export type MenuEntry =
  | { type: "cmd"; id: string; label?: string }
  | { type: "action"; label: string; run: () => unknown; shortcut?: string; disabled?: boolean; checked?: boolean; danger?: boolean }
  | { type: "sub"; label: string; items: MenuEntry[]; disabled?: boolean }
  | { type: "header"; label: string }
  | { type: "sep" };

interface Resolved {
  label: string;
  shortcut?: string;
  disabled: boolean;
  checked?: boolean;
  run?: () => void;
  sub?: MenuEntry[];
}

function resolve(e: MenuEntry): Resolved | null {
  if (e.type === "cmd") {
    const c = commands[e.id];
    if (!c) return null;
    return {
      label: e.label ?? c.label,
      shortcut: c.shortcut,
      disabled: c.enabled ? !c.enabled() : false,
      checked: c.checked ? c.checked() : undefined,
      run: () => runCommand(e.id),
    };
  }
  if (e.type === "action") return { label: e.label, shortcut: e.shortcut, disabled: !!e.disabled, checked: e.checked, run: () => void e.run() };
  if (e.type === "sub") return { label: e.label, disabled: !!e.disabled || e.items.length === 0, sub: e.items };
  return null;
}

interface Props {
  items: MenuEntry[];
  x: number;
  y: number;
  onClose: () => void;
  /** Called with -1/+1 when Left/Right is pressed at the top level (menu bar navigation). */
  onNavigate?: (dir: -1 | 1) => void;
  autoFocus?: boolean;
  level?: number;
}

export function PopupMenu({ items, x, y, onClose, onNavigate, autoFocus = true, level = 0 }: Props) {
  const ref = useRef<HTMLDivElement>(null);
  const [pos, setPos] = useState({ x, y });
  const [active, setActive] = useState(-1);
  const [openSub, setOpenSub] = useState<number | null>(null);
  const resolved = items.map(resolve);
  const focusable = resolved.map((r, i) => (r && !r.disabled ? i : -1)).filter((i) => i >= 0);

  useLayoutEffect(() => {
    const el = ref.current;
    if (!el) return;
    const r = el.getBoundingClientRect();
    let nx = x;
    let ny = y;
    if (nx + r.width > window.innerWidth - 4) nx = Math.max(4, level > 0 ? x - r.width - 220 : window.innerWidth - r.width - 4);
    if (ny + r.height > window.innerHeight - 4) ny = Math.max(4, window.innerHeight - r.height - 4);
    setPos({ x: nx, y: ny });
    if (autoFocus) el.focus();
  }, [x, y]);

  useEffect(() => {
    if (level > 0) return;
    const onDown = (e: MouseEvent) => {
      const t = e.target instanceof Element ? e.target : null;
      if (!t || (!t.closest(".menu") && !t.closest(".menubar-item"))) onClose();
    };
    const onBlur = () => onClose();
    window.addEventListener("mousedown", onDown, true);
    window.addEventListener("blur", onBlur);
    return () => {
      window.removeEventListener("mousedown", onDown, true);
      window.removeEventListener("blur", onBlur);
    };
  }, [onClose, level]);

  const activate = (i: number) => {
    const r = resolved[i];
    if (!r || r.disabled) return;
    if (r.sub) {
      setOpenSub(i);
      return;
    }
    onClose();
    r.run?.();
  };

  const onKey = (e: React.KeyboardEvent) => {
    const idx = focusable.indexOf(active);
    if (e.key === "ArrowDown") {
      setActive(focusable[(idx + 1) % focusable.length]);
    } else if (e.key === "ArrowUp") {
      setActive(focusable[(idx - 1 + focusable.length) % focusable.length]);
    } else if (e.key === "Home") setActive(focusable[0]);
    else if (e.key === "End") setActive(focusable[focusable.length - 1]);
    else if (e.key === "Enter" || e.key === " ") {
      if (active >= 0) activate(active);
    } else if (e.key === "Escape") {
      onClose();
    } else if (e.key === "ArrowRight") {
      if (active >= 0 && resolved[active]?.sub) setOpenSub(active);
      else onNavigate?.(1);
    } else if (e.key === "ArrowLeft") {
      if (level > 0) onClose();
      else onNavigate?.(-1);
    } else return;
    e.preventDefault();
    e.stopPropagation();
  };

  const menu = (
    <div className="menu" ref={ref} tabIndex={-1} style={{ left: pos.x, top: pos.y }} onKeyDown={onKey} role="menu">
      {items.map((e, i) => {
        if (e.type === "sep") return <div key={i} className="menu-sep" />;
        if (e.type === "header") return <div key={i} className="menu-header">{e.label}</div>;
        const r = resolved[i];
        if (!r) return null;
        return (
          <MenuRow
            key={i}
            r={r}
            danger={e.type === "action" && e.danger}
            active={active === i}
            onHover={() => {
              setActive(i);
              setOpenSub(r.sub ? i : null);
            }}
            onClick={() => activate(i)}
          >
            {openSub === i && r.sub && (
              <SubMenu
                items={r.sub}
                onClose={() => setOpenSub(null)}
                onCloseAll={onClose}
              />
            )}
          </MenuRow>
        );
      })}
    </div>
  );
  return level === 0 ? createPortal(menu, document.body) : menu;
}

function MenuRow({ r, active, onHover, onClick, danger, children }: { r: Resolved; active: boolean; onHover: () => void; onClick: () => void; danger?: boolean; children?: React.ReactNode }) {
  const ref = useRef<HTMLButtonElement>(null);
  useEffect(() => {
    if (active) ref.current?.scrollIntoView({ block: "nearest" });
  }, [active]);
  return (
    <>
      <button
        ref={ref}
        className={`menu-item${active ? " active" : ""}`}
        disabled={r.disabled}
        role="menuitem"
        tabIndex={-1}
        onMouseEnter={onHover}
        onMouseDown={(e) => e.preventDefault()}
        onClick={onClick}
        style={danger ? { color: "var(--danger)" } : undefined}
      >
        <span className="check">{r.checked ? <Check size={14} /> : null}</span>
        <span className="label">{r.label}</span>
        {r.shortcut && <span className="shortcut">{displayKeys(r.shortcut)}</span>}
        {r.sub && <ChevronRight size={14} style={{ marginLeft: 12, color: "var(--text-muted)" }} />}
      </button>
      {children}
    </>
  );
}

function SubMenu({ items, onClose, onCloseAll }: { items: MenuEntry[]; onClose: () => void; onCloseAll: () => void }) {
  const anchor = useRef<HTMLSpanElement>(null);
  const [pt, setPt] = useState<{ x: number; y: number } | null>(null);
  useLayoutEffect(() => {
    const btn = anchor.current?.previousElementSibling as HTMLElement | null;
    if (btn) {
      const r = btn.getBoundingClientRect();
      setPt({ x: r.right + 2, y: r.top - 4 });
    }
  }, []);
  return (
    <span ref={anchor} style={{ display: "contents" }}>
      {pt &&
        createPortal(
          <PopupMenu items={items} x={pt.x} y={pt.y} level={1} autoFocus={false} onClose={() => { onClose(); onCloseAll(); }} />,
          document.body,
        )}
    </span>
  );
}

/** State helper for context menus. */
export function useContextMenu() {
  const [menu, setMenu] = useState<{ x: number; y: number; items: MenuEntry[] } | null>(null);
  const open = (e: { clientX: number; clientY: number; preventDefault: () => void }, items: MenuEntry[]) => {
    e.preventDefault();
    setMenu({ x: e.clientX, y: e.clientY, items });
  };
  const node = menu ? <PopupMenu items={menu.items} x={menu.x} y={menu.y} onClose={() => setMenu(null)} /> : null;
  return { open, node, close: () => setMenu(null) };
}
