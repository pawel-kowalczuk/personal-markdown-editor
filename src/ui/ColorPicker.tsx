// Compact HSV colour picker with HEX input and optional alpha.
import { useEffect, useLayoutEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { HEX_RE } from "../settings/themes";

interface Rgba {
  r: number;
  g: number;
  b: number;
  a: number;
}

export function parseHex(hex: string): Rgba | null {
  if (!HEX_RE.test(hex)) return null;
  let h = hex.slice(1);
  if (h.length === 3) h = h.split("").map((c) => c + c).join("");
  const n = (i: number) => parseInt(h.slice(i, i + 2), 16);
  return { r: n(0), g: n(2), b: n(4), a: h.length === 8 ? n(6) / 255 : 1 };
}

export function toHex({ r, g, b, a }: Rgba, withAlpha: boolean): string {
  const p = (v: number) => Math.round(Math.min(255, Math.max(0, v))).toString(16).padStart(2, "0").toUpperCase();
  return `#${p(r)}${p(g)}${p(b)}${withAlpha && a < 1 ? p(a * 255) : ""}`;
}

function rgbToHsv({ r, g, b }: Rgba): [number, number, number] {
  const R = r / 255, G = g / 255, B = b / 255;
  const max = Math.max(R, G, B), min = Math.min(R, G, B), d = max - min;
  let h = 0;
  if (d) {
    if (max === R) h = ((G - B) / d) % 6;
    else if (max === G) h = (B - R) / d + 2;
    else h = (R - G) / d + 4;
    h *= 60;
    if (h < 0) h += 360;
  }
  return [h, max ? d / max : 0, max];
}

function hsvToRgb(h: number, s: number, v: number): [number, number, number] {
  const c = v * s, x = c * (1 - Math.abs(((h / 60) % 2) - 1)), m = v - c;
  const [r, g, b] = h < 60 ? [c, x, 0] : h < 120 ? [x, c, 0] : h < 180 ? [0, c, x] : h < 240 ? [0, x, c] : h < 300 ? [x, 0, c] : [c, 0, x];
  return [(r + m) * 255, (g + m) * 255, (b + m) * 255];
}

export function ColorPicker({ value, anchor, onChange, onClose, alpha }: { value: string; anchor: DOMRect; onChange: (hex: string) => void; onClose: () => void; alpha: boolean }) {
  const init = parseHex(value) ?? { r: 128, g: 128, b: 128, a: 1 };
  const [hsv, setHsv] = useState(() => rgbToHsv(init));
  const [a, setA] = useState(init.a);
  const [text, setText] = useState(value.toUpperCase());
  const ref = useRef<HTMLDivElement>(null);
  const [pos, setPos] = useState({ x: anchor.left, y: anchor.bottom + 4 });

  useLayoutEffect(() => {
    const el = ref.current;
    if (!el) return;
    const r = el.getBoundingClientRect();
    setPos({
      x: Math.min(anchor.left, window.innerWidth - r.width - 8),
      y: anchor.bottom + r.height + 8 > window.innerHeight ? Math.max(8, anchor.top - r.height - 4) : anchor.bottom + 4,
    });
  }, []);

  useEffect(() => {
    const down = (e: MouseEvent) => {
      if (!(e.target instanceof Node) || !ref.current?.contains(e.target)) onClose();
    };
    window.addEventListener("mousedown", down, true);
    return () => window.removeEventListener("mousedown", down, true);
  }, [onClose]);

  const emit = (h: number, s: number, v: number, al: number) => {
    const [r, g, b] = hsvToRgb(h, s, v);
    const hex = toHex({ r, g, b, a: al }, alpha);
    setText(hex);
    onChange(hex);
  };

  const dragArea = (e: React.PointerEvent, kind: "sv" | "hue") => {
    const el = e.currentTarget as HTMLElement;
    el.setPointerCapture(e.pointerId);
    const move = (ev: PointerEvent | React.PointerEvent) => {
      const r = el.getBoundingClientRect();
      const x = Math.min(1, Math.max(0, (ev.clientX - r.left) / r.width));
      const y = Math.min(1, Math.max(0, (ev.clientY - r.top) / r.height));
      setHsv((cur) => {
        const next: [number, number, number] = kind === "sv" ? [cur[0], x, 1 - y] : [x * 359.9, cur[1], cur[2]];
        emit(next[0], next[1], next[2], a);
        return next;
      });
    };
    move(e);
    const up = () => {
      el.removeEventListener("pointermove", move as any);
      el.removeEventListener("pointerup", up);
    };
    el.addEventListener("pointermove", move as any);
    el.addEventListener("pointerup", up);
  };

  const [h, s, v] = hsv;
  const valid = HEX_RE.test(text);
  return createPortal(
    <div
      className="picker"
      ref={ref}
      style={{ left: pos.x, top: pos.y }}
      onKeyDown={(e) => {
        if (e.key === "Escape") {
          e.stopPropagation();
          onClose();
        }
      }}
    >
      <div className="sv" style={{ background: `linear-gradient(to top, #000, transparent), linear-gradient(to right, #fff, hsl(${h}, 100%, 50%))` }} onPointerDown={(e) => dragArea(e, "sv")}>
        <span className="knob" style={{ left: `${s * 100}%`, top: `${(1 - v) * 100}%` }} />
      </div>
      <div className="hue" onPointerDown={(e) => dragArea(e, "hue")}>
        <span className="knob" style={{ left: `${(h / 360) * 100}%` }} />
      </div>
      {alpha && (
        <div className="alpha-row">
          <span>Krycie</span>
          <input
            type="range"
            min={0}
            max={100}
            value={Math.round(a * 100)}
            onChange={(e) => {
              const al = Number(e.target.value) / 100;
              setA(al);
              emit(h, s, v, al);
            }}
            aria-label="Krycie"
          />
        </div>
      )}
      <div className="hex-row">
        <span>HEX</span>
        <input
          className={`input${valid ? "" : " invalid"}`}
          value={text}
          spellCheck={false}
          autoFocus
          onChange={(e) => {
            const t = e.target.value.trim();
            setText(t);
            const rgba = parseHex(t);
            if (rgba) {
              setHsv(rgbToHsv(rgba));
              setA(rgba.a);
              onChange(t.toUpperCase());
            }
          }}
          onKeyDown={(e) => e.key === "Enter" && onClose()}
          aria-label="Wartość HEX"
        />
      </div>
    </div>,
    document.body,
  );
}
