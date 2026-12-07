import { useLayoutEffect, useRef, useState, type ReactNode, type RefObject } from 'react';
import { GRID } from '../../shared/engine/geometry';

export interface Metrics {
  cell: number;
  gap: number;
  pitch: number;
  size: number;
}

const GAP_RATIO = 0.13;

const metricsFor = (size: number): Metrics => {
  const cell = size / (GRID + (GRID - 1) * GAP_RATIO);
  const gap = cell * GAP_RATIO;
  return { cell, gap, pitch: cell + gap, size };
};

interface Props {
  gridRef?: RefObject<HTMLDivElement | null>;
  /** Cells to tint (e.g. sealed gaps in the result view). */
  marked?: ReadonlySet<string>;
  maxSize?: number;
  children: (m: Metrics) => ReactNode;
  className?: string;
}

/**
 * The case itself: a leather-handled, stitched frame around a 5×5 grid of sand slots.
 * Measures its own width so pieces can be positioned in pixels.
 */
export const Suitcase = ({ gridRef, marked, maxSize = 440, children, className }: Props) => {
  const outer = useRef<HTMLDivElement>(null);
  const [m, setM] = useState<Metrics>(() => metricsFor(320));

  useLayoutEffect(() => {
    const el = outer.current;
    if (!el) return;
    const update = () => {
      const pad = Math.max(14, Math.min(26, el.clientWidth * 0.05));
      const size = Math.min(maxSize, el.clientWidth - pad * 2 - 12);
      setM(metricsFor(Math.max(200, size)));
    };
    update();
    const ro = new ResizeObserver(update);
    ro.observe(el);
    return () => ro.disconnect();
  }, [maxSize]);

  const pad = Math.max(14, Math.min(24, m.size * 0.05));

  return (
    <div ref={outer} className={`flex w-full justify-center ${className ?? ''}`}>
      <div className="relative pt-5">
        {/* handle */}
        <div aria-hidden="true" className="absolute left-1/2 top-0 h-7 w-28 -translate-x-1/2">
          <div className="absolute inset-x-0 top-0 h-5 rounded-t-[14px] border-[5px] border-b-0 border-leather/85" />
          <div className="absolute -bottom-0.5 left-0 h-3 w-5 rounded-sm bg-leather/90" />
          <div className="absolute -bottom-0.5 right-0 h-3 w-5 rounded-sm bg-leather/90" />
        </div>
        <div
          className="relative rounded-[28px] bg-panel"
          style={{
            padding: pad,
            boxShadow:
              'inset 0 2px 0 rgba(255,255,255,0.7), inset 0 -3px 0 rgba(44,42,38,0.08), 0 1px 0 rgba(44,42,38,0.06), 0 14px 30px -18px rgba(44,42,38,0.45)',
          }}
        >
          {/* stitching */}
          <div
            aria-hidden="true"
            className="pointer-events-none absolute rounded-[21px] border-[1.5px] border-dashed border-stitch"
            style={{ inset: pad * 0.38 }}
          />
          {/* corner caps */}
          {(['left-0 top-0 rounded-tl-[28px]', 'right-0 top-0 rounded-tr-[28px]', 'bottom-0 left-0 rounded-bl-[28px]', 'bottom-0 right-0 rounded-br-[28px]'] as const).map(
            (pos) => (
              <div key={pos} aria-hidden="true" className={`pointer-events-none absolute size-6 bg-leather/15 ${pos}`} />
            ),
          )}
          <div ref={gridRef} className="no-touch relative" style={{ width: m.size, height: m.size }}>
            {Array.from({ length: GRID * GRID }, (_, k) => {
              const r = Math.floor(k / GRID);
              const c = k % GRID;
              return (
                <div
                  key={k}
                  className={`absolute rounded-[22%] ${marked?.has(`${r},${c}`) ? 'bg-brick-soft ring-2 ring-brick/50' : 'bg-slot'}`}
                  style={{
                    left: c * m.pitch,
                    top: r * m.pitch,
                    width: m.cell,
                    height: m.cell,
                    boxShadow: 'inset 0 2px 3px rgba(44,42,38,0.10), inset 0 -1px 0 rgba(255,255,255,0.55)',
                  }}
                />
              );
            })}
            {children(m)}
          </div>
        </div>
      </div>
    </div>
  );
};
