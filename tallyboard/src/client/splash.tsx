/**
 * Feed card. The set as it looks before the round: display dark, six cards face down in their
 * slots, today's board name chalked on the whiteboard, one yellow key to deal.
 */
import { StrictMode, useEffect, useState, type MouseEvent } from 'react';
import { createRoot } from 'react-dom/client';
import { requestExpandedMode } from '@devvit/web/client';
import './index.css';
import type { InitResponse } from '../shared/api';
import { dayLabel, type DayKey } from '../shared/dates';
import { TIERS } from '../shared/puzzle';
import { exactRate } from '../shared/service';
import { TargetScreen, TileRow } from './components/Board';
import { Archive } from './components/Sheets';
import { loadInit, setPending } from './lib/api';

const expand = (e: MouseEvent<HTMLButtonElement>, date?: DayKey) => {
  if (date) setPending({ date });
  try {
    requestExpandedMode(e.nativeEvent, 'game');
  } catch {
    location.href = `game.html${date ? `?date=${date}` : location.search}`;
  }
};

const Splash = () => {
  const [init, setInit] = useState<InitResponse | null>(null);
  const [archive, setArchive] = useState(false);

  useEffect(() => {
    const q = new URLSearchParams(location.search).get('date') ?? undefined;
    void loadInit(q).then((s) => setInit(s.init));
  }, []);

  const play = init?.play ?? null;
  const rate = init ? exactRate(init.stats) : null;
  const tier = init ? TIERS[init.tier] : null;

  return (
    <div className="frame relative mx-auto flex h-full max-w-[560px] flex-col">
      <section className="panel relative flex-none px-[clamp(12px,4vw,22px)] pb-3.5 pt-3.5">
        <div className="screw absolute bottom-[16px] left-[7px] hidden min-[400px]:block" />
        <div className="flex justify-center">
          <TargetScreen value={play ? init!.target : null} size="md" />
        </div>
        <div className="mt-3">
          <TileRow slots={init?.tiles ?? [1, 1, 1, 1, 1, 1]} kinds={Array(6).fill('dealt')} back={!play} disabled />
        </div>
      </section>

      <section className="min-h-0 flex-1 px-2.5 pt-2.5">
        <div className="gridpaper relative flex h-full flex-col items-center justify-center overflow-hidden rounded-[2px] px-5 text-center">
          <div className="pin absolute left-[22px] top-[13px]" />
          <div className="pin absolute right-[22px] top-[13px]" />
          <h1 className="text-[clamp(34px,10vw,44px)] font-bold leading-none tracking-[0.01em] text-[#1a2f86]">Tallyboard</h1>
          <p className="hand mt-1.5 text-[21px] font-bold leading-[26px] text-ink">
            {init ? `#${init.number}, ${dayLabel(init.date)}: ${tier!.name}` : 'Shuffling the cards'}
          </p>
          <p className="mt-1.5 max-w-[300px] text-[15px] leading-snug text-[#3f3a63]">
            {play
              ? `You declared ${play.declared} for ${play.points} points. A new board is dealt at 00:00 UTC.`
              : `Six cards, one number. Use + − × ÷ to hit the target. ${tier?.blurb ?? ''}`}
          </p>
          {rate !== null && <p className="hand mt-1.5 text-[18px] font-bold text-redpen">{rate}% got it dead on today</p>}
        </div>
      </section>

      <footer className="flex-none px-2.5 pb-3 pt-3">
        <div className="grid grid-cols-[1fr_auto] gap-2.5">
          <button type="button" className="buzzer h-[54px] text-[19px]" disabled={!init} onClick={(e) => expand(e)}>
            {play ? 'See your scorecard' : 'Deal me in'}
          </button>
          <button type="button" className="traykey h-[54px] px-4" disabled={!init} onClick={() => setArchive(true)}>
            Past boards
          </button>
        </div>
      </footer>

      {init && archive && (
        <Archive todayKey={init.today} current={init.date} history={init.history} onPick={(d, e) => expand(e, d)} onClose={() => setArchive(false)} />
      )}
    </div>
  );
};

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <Splash />
  </StrictMode>,
);
