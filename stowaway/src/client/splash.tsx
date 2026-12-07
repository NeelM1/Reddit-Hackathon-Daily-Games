import { StrictMode, useEffect, useState, type MouseEvent } from 'react';
import { createRoot } from 'react-dom/client';
import { requestExpandedMode } from '@devvit/web/client';
import './index.css';
import type { InitResponse } from '../shared/api';
import { formatTime } from '../shared/share';
import { loadInit } from './lib/api';
import { ItemIcon } from './lib/icons';

/** Inline feed card: a peek at today's items and a button into the full game. */
const Splash = () => {
  const [init, setInit] = useState<InitResponse | null>(null);
  useEffect(() => {
    void loadInit().then((s) => setInit(s.init));
  }, []);

  const open = (e: MouseEvent<HTMLButtonElement>) => {
    try {
      requestExpandedMode(e.nativeEvent, 'game');
    } catch {
      location.href = 'game.html';
    }
  };

  const rec = init?.userState;
  const cta = rec ? 'See your pack' : 'Start packing';
  const meta = !init
    ? ' '
    : rec
      ? rec.passed
        ? `Packed in ${formatTime(rec.elapsedMs)} · streak ${init.streak.current}`
        : 'Not packed this time. Peek at a solution.'
      : init.players
        ? `${init.players} Redditor${init.players === 1 ? ' has' : 's have'} packed it so far`
        : `${init.puzzle.items.length} items · ${init.puzzle.constraints.length} rules · one PACK`;

  return (
    <div className="flex h-full flex-col items-center justify-center gap-3 px-5 text-center">
      <div className="flex items-baseline gap-3">
        <h1 className="font-serif text-[30px] font-semibold leading-none tracking-tight">Stowaway</h1>
        <span className="label-caps text-ink-soft">{init ? `#${init.puzzleNumber}` : ''}</span>
      </div>
      <div className="relative mt-2 rounded-[20px] bg-panel px-4 pb-3 pt-4 shadow-[inset_0_2px_0_rgba(255,255,255,0.7),0_10px_24px_-16px_rgba(44,42,38,0.5)]">
        <div aria-hidden="true" className="absolute -top-3 left-1/2 h-4 w-16 -translate-x-1/2 rounded-t-[10px] border-[4px] border-b-0 border-leather/85" />
        <div className="pointer-events-none absolute inset-1.5 rounded-[16px] border border-dashed border-stitch" />
        <ul className="relative grid grid-cols-5 gap-1.5">
          {(init?.puzzle.items ?? []).slice(0, 10).map((item) => (
            <li key={item.id} className="grid size-11 place-items-center rounded-[10px]" style={{ background: item.color }} title={item.name}>
              <ItemIcon icon={item.icon} size={34} />
            </li>
          ))}
          {!init && Array.from({ length: 8 }, (_, i) => <li key={i} className="size-11 animate-pulse rounded-[10px] bg-slot" />)}
        </ul>
      </div>
      <p className="text-[14px] text-ink-soft">{meta}</p>
      <button
        type="button"
        onClick={open}
        className="h-12 rounded-2xl bg-forest px-10 font-mono text-[14px] uppercase tracking-[0.25em] text-cream shadow-[0_8px_20px_-10px_rgba(47,107,79,0.9)] hover:brightness-110"
      >
        {cta}
      </button>
    </div>
  );
};

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <Splash />
  </StrictMode>,
);
