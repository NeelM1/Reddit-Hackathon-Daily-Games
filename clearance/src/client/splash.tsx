import { StrictMode, useEffect, useState, type MouseEvent } from 'react';
import { createRoot } from 'react-dom/client';
import { requestExpandedMode } from '@devvit/web/client';
import './index.css';
import type { ShiftResponse } from '../shared/api';
import { slotLabel } from '../shared/dates';
import { STATUS_EMOJI } from '../shared/rules';
import { XrayView } from './components/XrayView';
import { loadShift } from './lib/api';

/** Inline feed card: a live X-ray of this shift's first tray and a button into the full game. */
const Splash = () => {
  const [data, setData] = useState<ShiftResponse | null>(null);
  useEffect(() => {
    void loadShift().then(setData).catch(() => undefined);
  }, []);

  const open = (e: MouseEvent<HTMLButtonElement>) => {
    try {
      requestExpandedMode(e.nativeEvent, 'game');
    } catch {
      location.href = 'game.html';
    }
  };

  const done = data?.progress?.results ?? [];
  const finished = done.length >= 5;
  const cta = finished ? 'See shift report' : done.length ? `Resume · tray ${done.length + 1}` : 'Start shift';
  const meta = !data
    ? ' '
    : finished
      ? `${data.progress?.score ?? 0}/100 · ${[...done].sort((a, b) => a.index - b.index).map((r) => STATUS_EMOJI[r.status]).join('')} · 🔥${data.streak.current}`
      : data.players
        ? `${data.players} screener${data.players === 1 ? '' : 's'} finished this shift`
        : '5 carry-ons · 4 scanner modes · find the contraband';

  return (
    <div className="flex h-full flex-col items-center justify-center gap-2.5 px-4 text-center">
      <div className="flex items-baseline gap-2.5">
        <span className="font-display text-[26px] font-bold tracking-[0.12em]">
          CLEAR<span className="text-metal">ANCE</span>
        </span>
        <span className="label text-[12px] text-ink-faint">{data ? `#${data.number} · ${slotLabel(data.date)}` : ''}</span>
      </div>
      <div className="crt relative aspect-[16/10] w-full max-w-[330px] overflow-hidden rounded-lg border-4 border-console shadow-[0_10px_30px_-12px_rgba(0,0,0,0.9)]">
        {data ? <XrayView tray={data.trays[0]!} mode="full" className="h-full w-full" /> : <div className="h-full w-full animate-pulse bg-screen" />}
      </div>
      <p className="text-[12px] text-ink-soft">{meta}</p>
      <button type="button" onClick={open} className="key border border-amber/50 px-8 py-2.5 text-amber">
        <span className="label text-[16px]">{cta}</span>
      </button>
    </div>
  );
};

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <Splash />
  </StrictMode>,
);
