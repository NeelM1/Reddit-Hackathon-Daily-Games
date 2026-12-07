/**
 * Feed card = the start overlay: today's vault sits dimmed behind one engraved plate with a
 * single PLAY key that opens the expanded game, which starts playing immediately.
 */
import { StrictMode, useEffect, useLayoutEffect, useRef, useState, type MouseEvent } from 'react';
import { createRoot } from 'react-dom/client';
import { requestExpandedMode } from '@devvit/web/client';
import './index.css';
import type { InitResponse } from '../shared/api';
import { lockedPins, MAX_TRIES } from '../shared/combo';
import type { DayKey } from '../shared/dates';
import { crackRate } from '../shared/service';
import { vaultForNumber } from '../shared/vaults';
import { Screws } from './components/Chrome';
import { Archive, TrophyShelf } from './components/Drawers';
import { AttemptTape, TumblerPins } from './components/Pins';
import { SafeDial } from './components/SafeDial';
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
  const [drawer, setDrawer] = useState<'shelf' | 'archive' | null>(null);
  const box = useRef<HTMLDivElement>(null);
  const [dialSize, setDialSize] = useState(220);

  useEffect(() => {
    const q = new URLSearchParams(location.search).get('date') ?? undefined;
    void loadInit(q).then((s) => setInit(s.init));
  }, []);

  useLayoutEffect(() => {
    const el = box.current;
    if (!el) return;
    const ro = new ResizeObserver(([e]) => e && setDialSize(Math.round(Math.max(140, Math.min(e.contentRect.width - 24, e.contentRect.height, 280)))));
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  const play = init?.play ?? null;
  const attempts = play?.attempts ?? [];
  const rate = init ? crackRate(init.stats) : null;
  const status = play?.status ?? null;
  const cta = status === 'cracked' || status === 'locked' ? 'OPEN RESULT' : status === 'playing' ? 'RESUME' : 'PLAY';
  const line =
    status === 'cracked'
      ? `Cracked in ${attempts.length}/${MAX_TRIES}. ${vaultForNumber(init!.number).name} is on your shelf.`
      : status === 'locked'
        ? 'This one stayed shut. A new lock opens at 00:00 UTC.'
        : status === 'playing'
          ? `Try ${attempts.length + 1} of ${MAX_TRIES} is waiting for you.`
          : 'Spin the dial. Read the pins. Crack the vault in 5 tries.';

  return (
    <div className="alu relative flex h-screen w-screen flex-col overflow-hidden">
      {/* the vault, dimmed */}
      <div aria-hidden="true" className="pointer-events-none flex flex-1 flex-col opacity-90">
        <div className="h-[44px] flex-none border-b-[1.5px] border-ink" />
        <div className="mx-auto w-full max-w-[460px] flex-none px-3 pt-2.5">
          <TumblerPins slots={[null, null, null]} locks={lockedPins(attempts)} active={null} live={0} last={attempts[attempts.length - 1] ?? null} revealKey={0} onSelect={() => {}} />
          <div className="mt-2.5">
            <AttemptTape attempts={attempts} />
          </div>
        </div>
        <div ref={box} className="grid min-h-0 flex-1 place-items-center py-2">
          <SafeDial size={dialSize} caption="" disabled />
        </div>
      </div>
      <div className="absolute inset-0 bg-[#141517]/40" />

      {/* start overlay */}
      <div className="absolute inset-0 flex items-center justify-center p-4">
        <div className="alu card-up relative w-full max-w-[340px] rounded-[6px] border-[1.5px] border-ink px-5 pb-4 pt-5 text-center shadow-[0_18px_40px_rgb(0_0_0/0.45)]">
          <Screws />
          <h1 className="font-head text-[40px] font-bold leading-none tracking-[0.14em]">TUMBLER</h1>
          <p className="mt-2.5"><span className="dymo" data-tilt="l">{init ? `DAY ${init.number} // VAULT #${init.number}` : 'DAY -- // VAULT #--'}</span></p>
          <p className="mx-auto mt-3 max-w-[270px] text-[14px] leading-snug">{line}</p>
          <p className="mt-2.5 flex items-center justify-center gap-1.5 text-[12.5px] font-medium text-etch">
            <span className="led" data-s={rate === null ? undefined : 'locked'} />
            {rate === null ? 'Nobody has cracked it yet' : `${rate}% cracked it today`}
          </p>
          <button type="button" onClick={(e) => expand(e)} disabled={!init} className="key key-brass mt-4 h-[50px] w-full text-[17px] tracking-[0.3em]">
            {cta}
          </button>
          <div className="mt-3 flex justify-center gap-5">
            <button type="button" className="textkey" onClick={() => setDrawer('shelf')} disabled={!init}>
              TROPHY SHELF {init ? `${new Set(init.shelf.map((s) => s.vaultId)).size}/30` : ''}
            </button>
            <button type="button" className="textkey" onClick={() => setDrawer('archive')} disabled={!init}>
              ARCHIVE
            </button>
          </div>
        </div>
      </div>

      {init && drawer === 'shelf' && <TrophyShelf shelf={init.shelf} todayKey={init.today} onClose={() => setDrawer(null)} />}
      {init && drawer === 'archive' && (
        <Archive todayKey={init.today} current={init.date} history={init.history} onPick={(d, e) => expand(e, d)} onClose={() => setDrawer(null)} />
      )}
    </div>
  );
};

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <Splash />
  </StrictMode>,
);
