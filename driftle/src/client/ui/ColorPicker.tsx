import { useEffect, useRef, useState, type PointerEvent } from 'react';

type Hsv = { h: number; s: number; v: number };

const hexToHsv = (hex: string): Hsv => {
  const r = parseInt(hex.slice(1, 3), 16) / 255;
  const g = parseInt(hex.slice(3, 5), 16) / 255;
  const b = parseInt(hex.slice(5, 7), 16) / 255;
  const max = Math.max(r, g, b);
  const min = Math.min(r, g, b);
  const d = max - min;
  let h = 0;
  if (d > 0) {
    if (max === r) h = ((g - b) / d) % 6;
    else if (max === g) h = (b - r) / d + 2;
    else h = (r - g) / d + 4;
    h *= 60;
    if (h < 0) h += 360;
  }
  return { h, s: max === 0 ? 0 : d / max, v: max };
};

const hsvToHex = ({ h, s, v }: Hsv): string => {
  const c = v * s;
  const x = c * (1 - Math.abs(((h / 60) % 2) - 1));
  const m = v - c;
  const [r, g, b] =
    h < 60 ? [c, x, 0] : h < 120 ? [x, c, 0] : h < 180 ? [0, c, x] : h < 240 ? [0, x, c] : h < 300 ? [x, 0, c] : [c, 0, x];
  const to = (n: number) =>
    Math.round((n + m) * 255)
      .toString(16)
      .padStart(2, '0');
  return `#${to(r)}${to(g)}${to(b)}`;
};

const clamp01 = (n: number) => Math.max(0, Math.min(1, n));

/** Saturation/value square + hue rail + hex field, like a paint program. */
export const ColorPicker = ({ value, onChange }: { value: string; onChange: (hex: string) => void }) => {
  const [hsv, setHsv] = useState<Hsv>(() => hexToHsv(value));
  const [text, setText] = useState(value.toUpperCase());
  const last = useRef(value);

  // follow external changes (eyedropper, swatches) without fighting the user's own drag
  useEffect(() => {
    if (value !== last.current) {
      last.current = value;
      setHsv(hexToHsv(value));
      setText(value.toUpperCase());
    }
  }, [value]);

  const commit = (next: Hsv) => {
    setHsv(next);
    const hex = hsvToHex(next);
    last.current = hex;
    setText(hex.toUpperCase());
    onChange(hex);
  };

  const dragSv = (e: PointerEvent<HTMLDivElement>) => {
    const r = e.currentTarget.getBoundingClientRect();
    commit({ h: hsv.h, s: clamp01((e.clientX - r.left) / r.width), v: clamp01(1 - (e.clientY - r.top) / r.height) });
  };
  const dragHue = (e: PointerEvent<HTMLDivElement>) => {
    const r = e.currentTarget.getBoundingClientRect();
    commit({ ...hsv, h: clamp01((e.clientX - r.left) / r.width) * 359.9 });
  };

  return (
    <div className="flex flex-col gap-2">
      <div
        className="relative h-32 w-full cursor-crosshair touch-none rounded-sm border border-[#d9ccb2]"
        style={{ background: `linear-gradient(to top, #000, transparent), linear-gradient(to right, #fff, hsl(${hsv.h} 100% 50%))` }}
        onPointerDown={(e) => {
          e.currentTarget.setPointerCapture(e.pointerId);
          dragSv(e);
        }}
        onPointerMove={(e) => e.buttons && dragSv(e)}
      >
        <span
          className="pointer-events-none absolute h-3.5 w-3.5 -translate-x-1/2 -translate-y-1/2 rounded-full border-2 border-white shadow-[0_0_0_1px_rgba(0,0,0,0.45)]"
          style={{ left: `${hsv.s * 100}%`, top: `${(1 - hsv.v) * 100}%`, background: value }}
        />
      </div>
      <div className="flex items-center gap-2">
        <span className="h-5 w-7 shrink-0 rounded-sm border border-[#d9ccb2]" style={{ background: value }} />
        <div
          className="relative h-3.5 flex-1 cursor-pointer touch-none rounded-full"
          style={{ background: 'linear-gradient(to right, #f00, #ff0, #0f0, #0ff, #00f, #f0f, #f00)' }}
          onPointerDown={(e) => {
            e.currentTarget.setPointerCapture(e.pointerId);
            dragHue(e);
          }}
          onPointerMove={(e) => e.buttons && dragHue(e)}
        >
          <span
            className="pointer-events-none absolute top-1/2 h-5 w-2 -translate-x-1/2 -translate-y-1/2 rounded-sm border-2 border-white shadow-[0_0_0_1px_rgba(0,0,0,0.45)]"
            style={{ left: `${(hsv.h / 360) * 100}%`, background: `hsl(${hsv.h} 100% 50%)` }}
          />
        </div>
      </div>
      <input
        value={text}
        maxLength={7}
        spellCheck={false}
        aria-label="Hex color"
        onChange={(e) => {
          const t = e.target.value.toUpperCase();
          setText(t);
          if (/^#[0-9A-F]{6}$/.test(t)) {
            const hex = t.toLowerCase();
            last.current = hex;
            setHsv(hexToHsv(hex));
            onChange(hex);
          }
        }}
        className="w-full rounded-sm border border-[#d9ccb2] bg-white px-2.5 py-1.5 font-mono text-sm font-bold text-[#2a2118] outline-none focus:border-[#ff5a36]"
      />
    </div>
  );
};
