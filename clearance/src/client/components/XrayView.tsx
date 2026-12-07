import { useRef, useState, type PointerEvent as RPointerEvent } from 'react';
import type { Layer, PublicItem, PublicTray } from '../../shared/types';
import { TRAY_H, TRAY_W } from '../../shared/types';

export type ScanMode = 'full' | 'organic' | 'metal' | 'invert';

export const MAT_COLOR = { organic: '#FF8C1A', inorganic: '#22C55E', metal: '#3B82F6' } as const;
const GHOST = '#7b8797';
const INK = '#0b1220';

export interface Mark {
  uid: string;
  kind: 'contraband' | 'missed' | 'false';
}

interface Paint {
  color: string;
  op: number;
  edge: number;
}

/** How one material layer looks in a scanner mode. */
const paint = (l: Layer, mode: ScanMode): Paint => {
  if (mode === 'invert') return { color: INK, op: Math.min(0.92, l.a * 0.78), edge: 0.9 };
  if (mode === 'full') return { color: MAT_COLOR[l.m], op: Math.min(0.9, l.a * 0.62), edge: Math.min(1, l.a + 0.35) };
  const keep = (mode === 'organic' && l.m === 'organic') || (mode === 'metal' && l.m === 'metal');
  return keep ? { color: MAT_COLOR[l.m], op: Math.min(1, l.a * 0.95), edge: Math.min(1, l.a + 0.45) } : { color: GHOST, op: l.a * 0.09, edge: l.a * 0.12 };
};

const LayerPaths = ({ layers, mode, dim = 1 }: { layers: readonly Layer[]; mode: ScanMode; dim?: number }) => (
  <>
    {layers.map((l, i) => {
      const p = paint(l, mode);
      if (l.w !== undefined)
        return <path key={i} d={l.d} fill="none" stroke={p.color} strokeOpacity={p.op * dim} strokeWidth={l.w} strokeLinecap="round" strokeLinejoin="round" />;
      return <path key={i} d={l.d} fill={p.color} fillOpacity={p.op * dim} stroke={p.color} strokeOpacity={p.edge * dim * 0.9} strokeWidth={mode === 'invert' ? 0.7 : 0.9} fillRule="evenodd" />;
    })}
  </>
);

const itemTransform = (it: PublicItem) => `translate(${it.x} ${it.y}) rotate(${it.rot})`;

const Grid = () => {
  const minor: string[] = [];
  const major: string[] = [];
  for (let x = 0; x <= TRAY_W; x += 10) (x % 50 === 0 ? major : minor).push(`M${x} 0V${TRAY_H}`);
  for (let y = 0; y <= TRAY_H; y += 10) (y % 50 === 0 ? major : minor).push(`M0 ${y}H${TRAY_W}`);
  return (
    <g pointerEvents="none">
      <path d={minor.join('')} stroke="#1f6feb" strokeOpacity={0.13} strokeWidth={0.5} />
      <path d={major.join('')} stroke="#1f6feb" strokeOpacity={0.32} strokeWidth={0.8} />
      {Array.from({ length: TRAY_W / 50 + 1 }, (_, i) => (
        <text key={`x${i}`} x={i * 50 + 2} y={9} fontSize={7} fill="#1f6feb" fillOpacity={0.75} fontFamily="JetBrains Mono">
          {i * 5}
        </text>
      ))}
      {Array.from({ length: Math.floor(TRAY_H / 50) }, (_, i) => (
        <text key={`y${i}`} x={2} y={(i + 1) * 50 - 2} fontSize={7} fill="#1f6feb" fillOpacity={0.75} fontFamily="JetBrains Mono">
          {(i + 1) * 5}
        </text>
      ))}
    </g>
  );
};

/** Reference bars for the two length rules, bottom-left of the screen. */
const RefBars = () => (
  <g transform={`translate(14 ${TRAY_H - 22})`} fontFamily="JetBrains Mono" pointerEvents="none">
    <rect x={-6} y={-12} width={262} height={28} rx={3} fill="#ffffff" fillOpacity={0.82} />
    <path d="M0 0h60M0 -4v8M60 -4v8" stroke="#dc2626" strokeWidth={1.6} />
    <text x={0} y={12} fontSize={7.5} fill="#dc2626">
      6 cm blade
    </text>
    <path d="M78 0h170M78 -4v8M248 -4v8" stroke={INK} strokeWidth={1.2} />
    <text x={78} y={12} fontSize={7.5} fill={INK}>
      17 cm tool
    </text>
  </g>
);

interface Props {
  tray: PublicTray;
  mode: ScanMode;
  marks?: readonly Mark[];
  /** Enable the drag-to-measure tape (INVERT + GRID). */
  measure?: boolean;
  className?: string;
}

export const XrayView = ({ tray, mode, marks = [], measure = false, className }: Props) => {
  const svgRef = useRef<SVGSVGElement>(null);
  const [tape, setTape] = useState<{ a: [number, number]; b: [number, number]; live: boolean } | null>(null);
  const dark = mode !== 'invert';
  const toSvg = (e: RPointerEvent<SVGSVGElement>): [number, number] => {
    const svg = svgRef.current;
    const m = svg?.getScreenCTM();
    if (!svg || !m) return [0, 0];
    const p = new DOMPoint(e.clientX, e.clientY).matrixTransform(m.inverse());
    return [p.x, p.y];
  };
  const onDown = (e: RPointerEvent<SVGSVGElement>) => {
    if (!measure) return;
    e.currentTarget.setPointerCapture(e.pointerId);
    const p = toSvg(e);
    setTape({ a: p, b: p, live: true });
  };
  const onMove = (e: RPointerEvent<SVGSVGElement>) => {
    if (!measure || !tape?.live) return;
    setTape({ ...tape, b: toSvg(e) });
  };
  const onUp = () => tape && setTape({ ...tape, live: false });
  const tapeLen = tape ? Math.hypot(tape.b[0] - tape.a[0], tape.b[1] - tape.a[1]) : 0;
  const byUid = new Map(tray.items.map((i) => [i.uid, i]));

  return (
    <svg
      ref={svgRef}
      viewBox={`0 0 ${TRAY_W} ${TRAY_H}`}
      className={className}
      style={{ touchAction: measure ? 'none' : 'auto', cursor: measure ? 'crosshair' : 'default', display: 'block' }}
      onPointerDown={onDown}
      onPointerMove={onMove}
      onPointerUp={onUp}
      role="img"
      aria-label={`X-ray of ${tray.bag.name} with ${tray.items.length} items, ${mode} mode`}
    >
      <defs>
        <filter id="xr-glow" x="-5%" y="-5%" width="110%" height="110%">
          <feGaussianBlur stdDeviation="2.4" result="b" />
          <feMerge>
            <feMergeNode in="b" />
            <feMergeNode in="SourceGraphic" />
          </feMerge>
        </filter>
      </defs>
      <rect width={TRAY_W} height={TRAY_H} fill={dark ? '#05080D' : '#E8EDF2'} />
      {mode === 'invert' && <Grid />}
      {/* the plastic tray itself */}
      <rect x={6} y={6} width={TRAY_W - 12} height={TRAY_H - 12} rx={22} fill="none" stroke={dark ? MAT_COLOR.inorganic : INK} strokeOpacity={dark ? (mode === 'full' ? 0.22 : 0.06) : 0.25} strokeWidth={3} />
      <g style={{ isolation: 'isolate' }} filter={dark ? 'url(#xr-glow)' : undefined}>
        <g transform={`translate(${TRAY_W / 2} ${TRAY_H / 2}) rotate(${tray.bag.rot})`} style={{ mixBlendMode: dark ? 'screen' : 'multiply' }}>
          <LayerPaths layers={tray.bag.layers} mode={mode} dim={0.45} />
        </g>
        {tray.items.map((it) => (
          <g key={it.uid} transform={itemTransform(it)} style={{ mixBlendMode: dark ? 'screen' : 'multiply' }}>
            <LayerPaths layers={it.layers} mode={mode} />
          </g>
        ))}
      </g>
      {mode === 'invert' &&
        tray.items
          .filter((it) => it.gauge)
          .map((it) => {
            const g = it.gauge!;
            return (
              <g key={`g-${it.uid}`} transform={itemTransform(it)} pointerEvents="none">
                <line x1={g.x1} x2={g.x2} y1={g.y} y2={g.y} stroke="#dc2626" strokeWidth={1.3} strokeDasharray="3 2" />
                <text x={g.x2 + 1.5} y={g.y + 2.5} fontSize={6.5} fill="#dc2626" fontFamily="JetBrains Mono" fontWeight={600}>
                  100
                </text>
              </g>
            );
          })}
      {mode === 'invert' && <RefBars />}
      {marks.map((m) => {
        const it = byUid.get(m.uid);
        if (!it) return null;
        const col = m.kind === 'false' ? '#f59e0b' : '#ef4444';
        return (
          <g key={`m-${m.uid}`} transform={itemTransform(it)} pointerEvents="none">
            <rect x={-it.w / 2 - 6} y={-it.h / 2 - 6} width={it.w + 12} height={it.h + 12} rx={6} fill={col} fillOpacity={0.08} stroke={col} strokeWidth={2.4} strokeDasharray={m.kind === 'missed' ? '7 4' : undefined} className="animate-pulse-ring" />
          </g>
        );
      })}
      {tape && tapeLen > 2 && (
        <g pointerEvents="none" fontFamily="JetBrains Mono">
          <line x1={tape.a[0]} y1={tape.a[1]} x2={tape.b[0]} y2={tape.b[1]} stroke="#e11d48" strokeWidth={1.6} />
          <circle cx={tape.a[0]} cy={tape.a[1]} r={2.6} fill="#e11d48" />
          <circle cx={tape.b[0]} cy={tape.b[1]} r={2.6} fill="#e11d48" />
          <g transform={`translate(${(tape.a[0] + tape.b[0]) / 2} ${(tape.a[1] + tape.b[1]) / 2 - 10})`}>
            <rect x={-26} y={-9} width={52} height={14} rx={3} fill="#e11d48" />
            <text x={0} y={1.5} fontSize={8.5} fill="#fff" textAnchor="middle" fontWeight={600}>
              {(tapeLen / 10).toFixed(1)} cm
            </text>
          </g>
        </g>
      )}
    </svg>
  );
};
