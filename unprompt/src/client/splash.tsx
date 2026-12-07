/**
 * Feed card: today's sketch being plotted on its sheet, the puzzle number and date, one line on what
 * to do, the attribution, and one button into the game.
 */
import { StrictMode, useEffect, useMemo, useState, type MouseEvent } from 'react';
import { createRoot } from 'react-dom/client';
import { requestExpandedMode } from '@devvit/web/client';
import './index.css';
import type { InitResponse } from '../shared/api';
import { dayLabel } from '../shared/dates';
import { decodeInk } from '../shared/ink';
import { Drafting } from './components/Drafting';
import { StreakIcon } from './components/Icons';
import { loadInit, setPending } from './lib/api';

const expand = (e: MouseEvent<HTMLButtonElement>, key?: string) => {
  if (key) setPending(key);
  try {
    requestExpandedMode(e.nativeEvent, 'game');
  } catch {
    location.href = `game.html${key ? `?key=${key}` : location.search}`;
  }
};

const Splash = () => {
  const [init, setInit] = useState<InitResponse | null>(null);
  const [vp, setVp] = useState({ w: window.innerWidth, h: window.innerHeight });

  useEffect(() => {
    const q = new URLSearchParams(location.search).get('key') ?? undefined;
    void loadInit(q).then((s) => setInit(s.init));
    const on = () => setVp({ w: window.innerWidth, h: window.innerHeight });
    window.addEventListener('resize', on);
    return () => window.removeEventListener('resize', on);
  }, []);

  const ink = useMemo(() => (init ? decodeInk(init.puzzle.ink) : []), [init]);
  const play = init?.play ?? null;
  const done = !!play && play.status !== 'playing';
  const size = Math.max(160, Math.min(300, vp.w - 64, vp.h - 250));

  return (
    <main className="mx-auto flex h-full max-w-[520px] flex-col items-center justify-center gap-4 px-5 text-center">
      <div className="pt-1">
        <Drafting size={size} ink={ink} playKey={1} ghost={null} showGhost={false} />
      </div>
      <div>
        <h1 className="flex items-baseline justify-center gap-2">
          <span className="text-[22px] font-bold tracking-[0.16em]">UNPROMPT</span>
          <span className="mono text-[17px] font-medium text-graphite">{init ? `#${String(init.puzzle.number).padStart(3, '0')}` : ''}</span>
        </h1>
        <p className="mt-1 text-[14.5px] leading-snug text-graphite">
          {done
            ? play.status === 'won'
              ? `You unprompted it in ${play.guesses.length}/5. A new sketch is plotted at 00:00 UTC.`
              : 'Today’s prompt got away. A new sketch is plotted at 00:00 UTC.'
            : 'A small AI was given a few words and drew this. Guess its prompt in five tries.'}
        </p>
        <p className="mono mt-1.5 flex items-center justify-center gap-3 text-[11.5px] text-pencil">
          <span>{init ? dayLabel(init.today) : ''}</span>
          {init && init.stats.players > 0 && <span>{init.stats.players} playing</span>}
          {init && init.streak.current > 0 && (
            <span className="flex items-center gap-1">
              <StreakIcon width={14} height={14} />
              {init.streak.current}
            </span>
          )}
        </p>
      </div>
      <div className="flex w-full max-w-[320px] flex-col gap-2">
        <button type="button" className="btn-ink h-[46px] text-[16px]" disabled={!init} onClick={(e) => expand(e)}>
          {done ? 'See my result' : play ? 'Keep guessing' : 'Start guessing'}
        </button>
        <p className="text-[11px] text-pencil">Sketches drawn by PenGPT (Sam Greydanus, Apache-2.0)</p>
      </div>
    </main>
  );
};

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <Splash />
  </StrictMode>,
);
