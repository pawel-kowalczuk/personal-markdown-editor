import { useRef, useState } from "react";
import { X, Circle, Plus } from "lucide-react";
import { writeText } from "@tauri-apps/plugin-clipboard-manager";
import { revealItemInDir } from "@tauri-apps/plugin-opener";
import { useApp } from "../state/store";
import { activateDoc, closeDoc, closeDocs, closeOthers, moveTab, newDocument, saveDoc } from "../docs/documents";
import { getView } from "../docs/runtime";
import { useContextMenu } from "./Menu";
import { REVEAL_LABEL } from "../app/platform";

export function TabBar() {
  const docs = useApp((s) => s.docs);
  const activeId = useApp((s) => s.activeId);
  const ctx = useContextMenu();
  const [drag, setDrag] = useState<{ id: string; over: number; side: "before" | "after" } | null>(null);
  const barRef = useRef<HTMLDivElement>(null);
  const dragStart = useRef<{ id: string; x: number; started: boolean } | null>(null);

  const targetIndex = (clientX: number): { index: number; side: "before" | "after" } => {
    const tabs = [...(barRef.current?.querySelectorAll<HTMLElement>(".tab") ?? [])];
    for (let i = 0; i < tabs.length; i++) {
      const r = tabs[i].getBoundingClientRect();
      if (clientX < r.left + r.width / 2) return { index: i, side: "before" };
      if (clientX < r.right) return { index: i, side: "after" };
    }
    return { index: Math.max(0, tabs.length - 1), side: "after" };
  };

  const onPointerDown = (e: React.PointerEvent, id: string) => {
    if (e.button === 1) {
      e.preventDefault();
      void closeDoc(id);
      return;
    }
    if (e.button !== 0) return;
    activateDoc(id);
    dragStart.current = { id, x: e.clientX, started: false };
    (e.currentTarget as HTMLElement).setPointerCapture(e.pointerId);
  };
  const onPointerMove = (e: React.PointerEvent) => {
    const d = dragStart.current;
    if (!d) return;
    if (!d.started && Math.abs(e.clientX - d.x) < 6) return;
    d.started = true;
    const t = targetIndex(e.clientX);
    setDrag({ id: d.id, over: t.index, side: t.side });
  };
  const onPointerUp = () => {
    const d = dragStart.current;
    dragStart.current = null;
    if (d?.started && drag) {
      const from = docs.findIndex((x) => x.id === d.id);
      let to = drag.over + (drag.side === "after" ? 1 : 0);
      if (from < to) to -= 1;
      if (to !== from) moveTab(d.id, to);
    }
    setDrag(null);
  };

  if (!docs.length) return null;
  return (
    <div className="tabbar" ref={barRef} role="tablist" aria-label="Otwarte dokumenty">
      {docs.map((d, i) => {
        const cls = ["tab"];
        if (d.id === activeId) cls.push("active");
        if (drag?.id === d.id) cls.push("dragging");
        if (drag && drag.over === i && drag.id !== d.id) cls.push(drag.side === "before" ? "drop-before" : "drop-after");
        return (
          <div
            key={d.id}
            className={cls.join(" ")}
            role="tab"
            aria-selected={d.id === activeId}
            title={d.path ?? d.name}
            onPointerDown={(e) => onPointerDown(e, d.id)}
            onPointerMove={onPointerMove}
            onPointerUp={onPointerUp}
            onPointerCancel={() => {
              dragStart.current = null;
              setDrag(null);
            }}
            onContextMenu={(e) =>
              ctx.open(e, [
                { type: "action", label: "Zapisz", run: () => saveDoc(d.id) },
                { type: "action", label: "Zamknij", shortcut: "Ctrl+W", run: () => closeDoc(d.id) },
                { type: "action", label: "Zamknij pozostałe", run: () => closeOthers(d.id), disabled: docs.length < 2 },
                { type: "action", label: "Zamknij wszystkie", run: () => closeDocs(docs.map((x) => x.id)) },
                { type: "action", label: "Zamknij zakładki po prawej", run: () => closeDocs(docs.slice(i + 1).map((x) => x.id)), disabled: i === docs.length - 1 },
                { type: "sep" },
                { type: "action", label: "Kopiuj pełną ścieżkę", run: () => d.path && writeText(d.path), disabled: !d.path },
                { type: "action", label: REVEAL_LABEL, run: () => d.path && revealItemInDir(d.path), disabled: !d.path },
              ])
            }
          >
            <span className={`tab-name${d.conflict ? " conflict" : ""}`}>
              {d.name}
              {d.dirty ? "*" : ""}
            </span>
            <button
              className="tab-close"
              aria-label={`Zamknij ${d.name}`}
              tabIndex={-1}
              onPointerDown={(e) => e.stopPropagation()}
              onClick={(e) => {
                e.stopPropagation();
                void closeDoc(d.id);
              }}
            >
              {d.saving ? <Circle size={10} /> : <X size={14} />}
            </button>
          </div>
        );
      })}
      <button
        className="tab-new"
        data-tip="Nowy dokument"
        data-kbd="Ctrl+N"
        aria-label="Nowy dokument"
        onClick={() => {
          newDocument("", { atEnd: true });
          requestAnimationFrame(() => {
            barRef.current?.scrollTo({ left: barRef.current.scrollWidth });
            getView()?.focus();
          });
        }}
      >
        <Plus size={15} />
      </button>
      {ctx.node}
    </div>
  );
}
