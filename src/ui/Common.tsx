// Small shared UI pieces: splitter, tooltip, toasts, generic dialog host.
import { useEffect, useRef, useState } from "react";
import { useApp, type ActiveDialog } from "../state/store";
import { displayKeys } from "../app/platform";

export function Splitter({ onDrag, horizontal, onEnd }: { onDrag: (delta: number, total: { x: number; y: number }) => void; horizontal?: boolean; onEnd?: () => void }) {
  const [dragging, setDragging] = useState(false);
  const start = useRef({ x: 0, y: 0 });
  return (
    <div
      className={`splitter${horizontal ? " h" : ""}${dragging ? " dragging" : ""}`}
      role="separator"
      aria-orientation={horizontal ? "horizontal" : "vertical"}
      onPointerDown={(e) => {
        e.preventDefault();
        start.current = { x: e.clientX, y: e.clientY };
        setDragging(true);
        (e.currentTarget as HTMLElement).setPointerCapture(e.pointerId);
      }}
      onPointerMove={(e) => {
        if (!dragging) return;
        onDrag(horizontal ? e.clientY - start.current.y : e.clientX - start.current.x, { x: e.clientX, y: e.clientY });
      }}
      onPointerUp={() => {
        setDragging(false);
        onEnd?.();
      }}
    />
  );
}

/** Global tooltip for elements with data-tip / data-kbd attributes. */
export function Tooltip() {
  const [tip, setTip] = useState<{ text: string; kbd: string; x: number; y: number; wrap: boolean } | null>(null);
  useEffect(() => {
    let timer: number | undefined;
    let current: HTMLElement | null = null;
    const over = (e: MouseEvent) => {
      const el = (e.target as HTMLElement).closest<HTMLElement>("[data-tip]");
      if (el === current) return;
      current = el;
      clearTimeout(timer);
      setTip(null);
      if (!el) return;
      timer = window.setTimeout(() => {
        const r = el.getBoundingClientRect();
        setTip({ text: el.dataset.tip!, kbd: el.dataset.kbd ?? "", x: r.left, y: r.bottom + 6, wrap: el.dataset.tipWrap !== undefined });
      }, 450);
    };
    const hide = () => {
      clearTimeout(timer);
      current = null;
      setTip(null);
    };
    window.addEventListener("mouseover", over);
    window.addEventListener("mousedown", hide, true);
    window.addEventListener("blur", hide);
    return () => {
      window.removeEventListener("mouseover", over);
      window.removeEventListener("mousedown", hide, true);
      window.removeEventListener("blur", hide);
    };
  }, []);
  const ref = useRef<HTMLDivElement>(null);
  const [x, setX] = useState(0);
  useEffect(() => {
    if (tip && ref.current) {
      const w = ref.current.offsetWidth;
      setX(Math.min(tip.x, window.innerWidth - w - 6));
    }
  }, [tip]);
  if (!tip) return null;
  return (
    <div className={`tooltip${tip.wrap ? " wrap" : ""}`} ref={ref} style={{ left: x || tip.x, top: tip.y }} role="tooltip">
      {tip.text}
      {tip.kbd && <span className="kbd">{displayKeys(tip.kbd)}</span>}
    </div>
  );
}

export function Toasts() {
  const toasts = useApp((s) => s.toasts);
  return (
    <div className="toasts" aria-live="polite">
      {toasts.map((t) => (
        <div key={t.id} className={`toast ${t.kind}`}>
          {t.text}
        </div>
      ))}
    </div>
  );
}

export function Modal({ children, onCancel, wide, xwide, label }: { children: React.ReactNode; onCancel: () => void; wide?: boolean; xwide?: boolean; label: string }) {
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const prev = document.activeElement as HTMLElement | null;
    const el = ref.current;
    const first = el?.querySelector<HTMLElement>("[data-autofocus]") ?? el?.querySelector<HTMLElement>("input, select, button.primary, button");
    first?.focus();
    if (first instanceof HTMLInputElement) first.select();
    return () => prev?.focus?.();
  }, []);
  const onKey = (e: React.KeyboardEvent) => {
    if (e.key === "Escape") {
      e.preventDefault();
      e.stopPropagation();
      onCancel();
    } else if (e.key === "Tab") {
      // Keep focus inside the dialog.
      const items = [...(ref.current?.querySelectorAll<HTMLElement>("button:not(:disabled), input, select, [tabindex='0']") ?? [])];
      if (!items.length) return;
      const i = items.indexOf(document.activeElement as HTMLElement);
      if (e.shiftKey && i <= 0) {
        e.preventDefault();
        items[items.length - 1].focus();
      } else if (!e.shiftKey && i === items.length - 1) {
        e.preventDefault();
        items[0].focus();
      }
    }
  };
  return (
    <div className="modal-backdrop" onMouseDown={(e) => e.target === e.currentTarget && e.preventDefault()}>
      <div className={`dialog${wide ? " wide" : ""}${xwide ? " xwide" : ""}`} ref={ref} role="dialog" aria-modal="true" aria-label={label} onKeyDown={onKey}>
        {children}
      </div>
    </div>
  );
}

function GenericDialog({ d }: { d: ActiveDialog }) {
  const [values, setValues] = useState<Record<string, string>>(() => Object.fromEntries((d.fields ?? []).map((f) => [f.id, f.value])));
  const [error, setError] = useState<string | null>(null);
  const primary = d.buttons.find((b) => b.primary) ?? d.buttons[0];
  const finish = (button: string) => {
    if (button !== d.cancelId && d.validate) {
      const err = d.validate(values);
      if (err) {
        setError(err);
        return;
      }
    }
    d.resolve({ button, values });
  };
  return (
    <Modal onCancel={() => d.resolve({ button: d.cancelId, values })} label={d.title}>
      <div className="dialog-title">{d.title}</div>
      <div className="dialog-body">
        {d.message}
        {d.details && d.details.length > 0 && <div className="details">{d.details.join("\n")}</div>}
        {(d.fields ?? []).map((f) => (
          <div className="field" key={f.id}>
            <label htmlFor={`f-${f.id}`}>{f.label}</label>
            <input
              id={`f-${f.id}`}
              className={`input${error ? " invalid" : ""}`}
              value={values[f.id]}
              placeholder={f.placeholder}
              data-autofocus={f.autoFocus ? "" : undefined}
              list={f.list ? `l-${f.id}` : undefined}
              spellCheck={false}
              onChange={(e) => {
                setValues({ ...values, [f.id]: e.target.value });
                setError(null);
              }}
              onKeyDown={(e) => {
                if (e.key === "Enter") {
                  e.preventDefault();
                  finish(primary.id);
                }
              }}
            />
            {f.list && (
              <datalist id={`l-${f.id}`}>
                {f.list.map((o) => (
                  <option key={o} value={o} />
                ))}
              </datalist>
            )}
          </div>
        ))}
        {error && (
          <div className="field">
            <span className="error">{error}</span>
          </div>
        )}
      </div>
      <div className="dialog-buttons">
        {d.buttons.map((b) => (
          <button key={b.id} className={`btn${b.primary ? " primary" : ""}${b.danger ? " danger" : ""}`} data-autofocus={b.primary && !d.fields?.length ? "" : undefined} onClick={() => finish(b.id)}>
            {b.label}
          </button>
        ))}
      </div>
    </Modal>
  );
}

export function DialogHost() {
  const dialogs = useApp((s) => s.dialogs);
  const top = dialogs[dialogs.length - 1];
  return top ? <GenericDialog key={dialogs.length + top.title} d={top} /> : null;
}
