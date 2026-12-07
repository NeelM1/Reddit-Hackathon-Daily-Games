import { useMemo } from 'react';
import type { PublicItem, PublicTray } from '../../shared/types';
import { TRAY_H, TRAY_W } from '../../shared/types';

export interface BinSlot {
  item: PublicItem;
  x: number;
  y: number;
  rot: number;
  /** Footprint after rotation (mm, unscaled). */
  fw: number;
  fh: number;
}

/** Shelf-pack the tray's items flat in the bin at one uniform scale (sizes stay honest relative to each other). */
export const layoutBin = (items: readonly PublicItem[]): { slots: BinSlot[]; scale: number } => {
  const pad = 14;
  const gap = 12;
  const areaW = TRAY_W - pad * 2;
  const areaH = TRAY_H - pad * 2 - 6;
  const flat = items.map((item) => {
    const rot = item.w >= item.h ? 0 : 90;
    return { item, rot, fw: Math.max(item.w, item.h), fh: Math.min(item.w, item.h) };
  });
  flat.sort((a, b) => b.fh - a.fh || b.fw - a.fw);
  const tryScale = (s: number): BinSlot[] | null => {
    const out: BinSlot[] = [];
    let x = 0;
    let y = 0;
    let rowH = 0;
    for (const f of flat) {
      const w = f.fw * s;
      const h = f.fh * s;
      if (w > areaW) return null;
      if (x + w > areaW) {
        y += rowH + gap;
        x = 0;
        rowH = 0;
      }
      out.push({ item: f.item, x: pad + x + w / 2, y: pad + y + h / 2 + 4, rot: f.rot, fw: f.fw, fh: f.fh });
      x += w + gap;
      rowH = Math.max(rowH, h);
    }
    return y + rowH <= areaH ? out : null;
  };
  let lo = 0.15;
  let hi = 1.6;
  let best = tryScale(lo) ?? [];
  for (let i = 0; i < 18; i++) {
    const mid = (lo + hi) / 2;
    const r = tryScale(mid);
    if (r) {
      best = r;
      lo = mid;
    } else hi = mid;
  }
  // centre each shelf row horizontally
  const rows = new Map<number, BinSlot[]>();
  for (const s of best) {
    const key = Math.round(s.y - (s.fh * lo) / 2);
    const arr = rows.get(key) ?? [];
    arr.push(s);
    rows.set(key, arr);
  }
  for (const row of rows.values()) {
    const left = Math.min(...row.map((s) => s.x - (s.fw * lo) / 2));
    const right = Math.max(...row.map((s) => s.x + (s.fw * lo) / 2));
    const shift = (TRAY_W - (right - left)) / 2 - left;
    for (const s of row) s.x += shift;
  }
  return { slots: best, scale: lo };
};

const darken = 'rgba(0,0,0,0.38)';

export const PhysicalItem = ({ item }: { item: PublicItem }) => (
  <>
    {item.layers.map((l, i) => {
      if (l.p === null) return null;
      if (l.w !== undefined) return <path key={i} d={l.d} fill="none" stroke={l.p} strokeWidth={Math.max(l.w, 1.4)} strokeLinecap="round" strokeLinejoin="round" />;
      return <path key={i} d={l.d} fill={l.p} stroke={darken} strokeWidth={1} fillRule="evenodd" />;
    })}
  </>
);

export interface BinMark {
  uid: string;
  kind: 'contraband' | 'missed' | 'false' | 'ok';
}

interface Props {
  tray: PublicTray;
  tagged: ReadonlySet<string>;
  selected: string | null;
  onSelect?: ((uid: string) => void) | undefined;
  marks?: readonly BinMark[];
  className?: string;
}

/** Top-down physical bin: items laid out flat and selectable. */
export const SearchBin = ({ tray, tagged, selected, onSelect, marks = [], className }: Props) => {
  const { slots, scale } = useMemo(() => layoutBin(tray.items), [tray]);
  const markOf = new Map(marks.map((m) => [m.uid, m.kind]));
  return (
    <svg viewBox={`0 0 ${TRAY_W} ${TRAY_H}`} className={className} style={{ display: 'block' }} role="group" aria-label="Search bin">
      <defs>
        <filter id="bin-shadow" x="-10%" y="-10%" width="130%" height="130%">
          <feDropShadow dx="2" dy="4" stdDeviation="3" floodColor="#000" floodOpacity="0.45" />
        </filter>
        <linearGradient id="bin-floor" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stopColor="#3a414c" />
          <stop offset="1" stopColor="#2b3139" />
        </linearGradient>
        <pattern id="bin-ribs" width="24" height="24" patternUnits="userSpaceOnUse">
          <path d="M0 12h24" stroke="#ffffff" strokeOpacity="0.025" strokeWidth="2" />
        </pattern>
      </defs>
      <rect width={TRAY_W} height={TRAY_H} fill="#1b2027" />
      <rect x={4} y={4} width={TRAY_W - 8} height={TRAY_H - 8} rx={24} fill="url(#bin-floor)" stroke="#4a525e" strokeWidth={2} />
      <rect x={4} y={4} width={TRAY_W - 8} height={TRAY_H - 8} rx={24} fill="url(#bin-ribs)" />
      <rect x={12} y={12} width={TRAY_W - 24} height={TRAY_H - 24} rx={18} fill="none" stroke="#000" strokeOpacity={0.35} strokeWidth={6} />
      {slots.map((s) => {
        const isSel = s.item.uid === selected;
        const isTag = tagged.has(s.item.uid);
        const mk = markOf.get(s.item.uid);
        const w = s.fw * scale;
        const h = s.fh * scale;
        const outline = mk === 'contraband' ? '#22c55e' : mk === 'missed' ? '#ef4444' : mk === 'false' ? '#f59e0b' : isTag ? '#ef4444' : isSel ? '#38bdf8' : null;
        return (
          <g
            key={s.item.uid}
            transform={`translate(${s.x} ${s.y})`}
            onClick={onSelect ? () => onSelect(s.item.uid) : undefined}
            style={{ cursor: onSelect ? 'pointer' : 'default' }}
            role={onSelect ? 'button' : undefined}
            aria-label={`${s.item.name}${isTag ? ', tagged for confiscation' : ''}`}
            aria-pressed={onSelect ? isTag : undefined}
          >
            <rect x={-w / 2 - 6} y={-h / 2 - 6} width={w + 12} height={h + 12} rx={8} fill={isSel ? '#38bdf8' : '#000'} fillOpacity={isSel ? 0.08 : 0.001} />
            <g transform={`scale(${scale}) rotate(${s.rot})`} filter="url(#bin-shadow)">
              <PhysicalItem item={s.item} />
            </g>
            {outline && <rect x={-w / 2 - 5} y={-h / 2 - 5} width={w + 10} height={h + 10} rx={7} fill="none" stroke={outline} strokeWidth={2.2} strokeDasharray={mk === 'missed' ? '6 4' : isSel && !isTag && !mk ? '4 3' : undefined} />}
            {isTag && !mk && (
              <g transform={`translate(${w / 2 + 2} ${-h / 2 - 4}) rotate(12)`}>
                <rect x={-30} y={-8} width={60} height={14} rx={2} fill="#ef4444" />
                <circle cx={-24} cy={-1} r={2} fill="#7f1d1d" />
                <text x={3} y={2.5} fontSize={7.5} fill="#fff" textAnchor="middle" fontFamily="Barlow Condensed" fontWeight={700} letterSpacing={1}>
                  CONFISCATE
                </text>
              </g>
            )}
            {isSel && (
              <g fontFamily="JetBrains Mono" fontSize={8} fill="#7dd3fc" pointerEvents="none">
                <path d={`M${-w / 2} ${h / 2 + 10}h${w}M${-w / 2} ${h / 2 + 6}v8M${w / 2} ${h / 2 + 6}v8`} stroke="#7dd3fc" strokeWidth={1} />
                <rect x={-22} y={h / 2 + 12} width={44} height={11} rx={2} fill="#0b1220" />
                <text x={0} y={h / 2 + 20.5} textAnchor="middle">
                  {(s.fw / 10).toFixed(1)} cm
                </text>
              </g>
            )}
          </g>
        );
      })}
    </svg>
  );
};
