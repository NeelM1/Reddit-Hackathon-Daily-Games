import './index.css';
import { Flame } from 'lucide-react';
import { RankBadge } from './ui/RankBadge';

import { StrictMode, useEffect, useMemo, useState } from 'react';
import { createRoot } from 'react-dom/client';
import { context, navigateTo, requestExpandedMode } from '@devvit/web/client';
import { dayNumber, formatDayShort, formatTime, isDayKey, msUntilRollover, utcDayKey, type DayKey } from '../shared/date';
import { generateTrack, minimapPoints } from '../shared/track';
import { biomeForDay } from '../shared/biomes';
import type { InitResponse } from '../shared/api';
import { api } from './state/api';

const postDay = (): DayKey => {
  const d: unknown = context.postData ? Reflect.get(context.postData, 'day') : undefined;
  return isDayKey(d) ? d : utcDayKey();
};

/** The day's track drawn as a glowing line, start and finish marked. Pure SVG, no WebGL. */
const Minimap = ({ day }: { day: DayKey }) => {
  const { path, start, finish, viewBox } = useMemo(() => {
    const t = generateTrack(day);
    const pts = minimapPoints(t, 4);
    const pad = 16;
    const { minX, maxX, minZ, maxZ } = t.bounds;
    // mirror x so the map matches the chase-cam handedness (left turns curve left)
    const toXY = ([x, z]: [number, number]): [number, number] => [maxX - x + pad, maxZ - z + pad];
    const mapped = pts.map(toXY);
    const d = mapped.map(([x, y], i) => `${i === 0 ? 'M' : 'L'}${x.toFixed(1)},${y.toFixed(1)}`).join('');
    const si = Math.round(t.startS);
    const fi = Math.round(t.finishS);
    return {
      path: d,
      start: toXY([t.x[si] ?? 0, t.z[si] ?? 0]),
      finish: toXY([t.x[fi] ?? 0, t.z[fi] ?? 0]),
      viewBox: `0 0 ${maxX - minX + pad * 2} ${maxZ - minZ + pad * 2}`,
    };
  }, [day]);
  return (
    <svg viewBox={viewBox} className="h-full w-full" role="img" aria-label="Today's track map">
      <path d={path} fill="none" stroke="#7c3f1d" strokeWidth="26" strokeLinecap="round" strokeLinejoin="round" opacity="0.55" />
      <path d={path} fill="none" stroke="#3d424f" strokeWidth="13" strokeLinecap="round" strokeLinejoin="round" />
      <path d={path} fill="none" stroke="#22d3ee" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round" strokeDasharray="7 6" opacity="0.9" />
      <circle cx={start[0]} cy={start[1]} r="9" fill="#22c55e" stroke="#0b1220" strokeWidth="3" />
      <circle cx={finish[0]} cy={finish[1]} r="9" fill="#f8fafc" stroke="#0b1220" strokeWidth="3" />
    </svg>
  );
};

const useCountdown = (): string => {
  const [ms, setMs] = useState(msUntilRollover);
  useEffect(() => {
    const id = window.setInterval(() => setMs(msUntilRollover()), 30_000);
    return () => window.clearInterval(id);
  }, []);
  const h = Math.floor(ms / 3_600_000);
  const m = Math.floor((ms % 3_600_000) / 60_000);
  return `${h}h ${String(m).padStart(2, '0')}m`;
};


export const Splash = () => {
  const day = postDay();
  const [data, setData] = useState<InitResponse | null>(null);
  const countdown = useCountdown();
  useEffect(() => {
    api.init(true).then(setData, () => setData(null));
  }, []);
  const locked = data?.locked ?? day < utcDayKey();
  const top = data?.top.slice(0, 3) ?? [];
  const recapTop = data?.recap?.podium ?? [];

  return (
    <div className="relative flex h-full flex-col overflow-hidden bg-gradient-to-b from-[#f6c99a] via-[#e9a670] to-[#a95a32] text-white">
      {/* canyon silhouettes */}
      <svg className="pointer-events-none absolute inset-x-0 bottom-0 h-1/2 w-full" viewBox="0 0 400 200" preserveAspectRatio="none" aria-hidden>
        <path d="M0 200V80l40-20 30 30 50-50 40 35 35-25 45 40 40-30 45 25 35-15 40 30v100z" fill="#8a4523" opacity="0.55" />
        <path d="M0 200v-60l55-15 35 25 60-30 50 30 45-20 55 25 50-15 50 20v40z" fill="#5f2e17" opacity="0.7" />
      </svg>

      <header className="relative z-10 flex items-start justify-between px-4 pt-4">
        <div>
          <div className="font-mono text-[11px] font-black tracking-[0.3em] text-[#0b1220]/70">
            {formatDayShort(day)} · {biomeForDay(day).name.toUpperCase()}
          </div>
          <h1 className="font-display text-4xl font-bold leading-none tracking-wide text-[#0b1220]">
            DOWNSHIFT <span className="text-[#0e7490]">#{dayNumber(day)}</span>
          </h1>
        </div>
        <div className="rounded-xl bg-[#0b1220]/80 px-2.5 py-1.5 text-right font-mono">
          <div className="text-[9px] font-bold tracking-[0.2em] text-slate-400">{locked ? 'STATUS' : 'NEW TRACK IN'}</div>
          <div className="text-sm font-black text-white">{locked ? 'FINAL' : countdown}</div>
        </div>
      </header>

      <div className="relative z-10 mx-4 mt-2 min-h-0 flex-1">
        <Minimap day={day} />
      </div>

      <div className="relative z-10 mx-3 mb-3 flex flex-col gap-2 rounded-2xl bg-[#0b1220]/85 p-3 backdrop-blur-sm">
        <div className="flex items-center justify-between font-mono text-[11px] text-slate-300">
          <span>
            <b className="text-white">{(data?.stats.drifters ?? 0).toLocaleString('en-US')}</b> drifters ·{' '}
            <b className="text-white">{(data?.stats.drives ?? 0).toLocaleString('en-US')}</b> drives
          </span>
          {data?.pb ? (
            <span className="tabular font-black text-go">
              YOU #{data.pb.rank} · {formatTime(data.pb.timeMs)}
            </span>
          ) : data?.streak.count ? (
            <span className="inline-flex items-center gap-1 font-black text-orange-300">
              <Flame size={12} /> {data.streak.count}-day streak
            </span>
          ) : null}
        </div>
        <ol className="flex flex-col gap-0.5">
          {(locked && recapTop.length ? recapTop : top).map((r, i) => (
            <li key={r.username + i} className="tabular flex items-center gap-2 font-mono text-[13px]">
              <RankBadge rank={i + 1} />
              <span className="min-w-0 flex-1 truncate font-bold">{r.username}</span>
              <span className="font-black">{formatTime(r.timeMs)}</span>
            </li>
          ))}
          {top.length === 0 && recapTop.length === 0 && (
            <li className="font-mono text-[13px] text-slate-400">No times yet. Set the pace.</li>
          )}
        </ol>
        <div className="flex gap-2">
          <button
            type="button"
            onClick={(e) => requestExpandedMode(e.nativeEvent, 'game', { title: `Downshift #${dayNumber(day)}` })}
            className="flex min-h-12 flex-1 items-center justify-center rounded-xl bg-go font-mono text-lg font-black tracking-widest text-[#0b1220] shadow-[0_0_24px_rgb(34_197_94/0.45)] transition active:scale-[0.97]"
          >
            {locked ? 'VIEW RECAP' : 'DRIVE ▶'}
          </button>
          {locked && data?.todayPostUrl && (
            <button
              type="button"
              onClick={() => data.todayPostUrl && navigateTo(data.todayPostUrl)}
              className="min-h-12 rounded-xl bg-arch px-3 font-mono text-sm font-black text-[#0b1220] transition active:scale-[0.97]"
            >
              TODAY →
            </button>
          )}
        </div>
      </div>
    </div>
  );
};

const root = document.getElementById('root');
if (root) {
  createRoot(root).render(
    <StrictMode>
      <Splash />
    </StrictMode>
  );
}
