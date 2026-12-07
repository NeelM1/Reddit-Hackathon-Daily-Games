import { useCallback, useEffect, useLayoutEffect, useRef, useState, type MouseEvent } from 'react';
import type { InitResponse, PlayRecord, ShelfEntry, Stats, StreakInfo } from '../shared/api';
import { lockedPins, type Combo } from '../shared/combo';
import { isPlayableDay, type DayKey } from '../shared/dates';
import { vaultForNumber } from '../shared/vaults';
import { Controls, Hud } from './components/Chrome';
import { Archive, TrophyShelf } from './components/Drawers';
import { EndCard } from './components/EndCard';
import { AttemptTape, TumblerPins } from './components/Pins';
import { SafeDial, type SafeDialHandle } from './components/SafeDial';
import * as sfx from './game/audio';
import { crack, loadInit, loadSlots, markHint, saveSlots, seenHint, shareToThread, subscribe, takePending, type Mode } from './lib/api';

type Drawer = 'shelf' | 'archive' | null;
type Phase = 'play' | 'opening' | 'done';

const EMPTY: (number | null)[] = [null, null, null];
const wait = (ms: number) => new Promise((r) => setTimeout(r, ms));
const reducedMotion = () => typeof matchMedia === 'function' && matchMedia('(prefers-reduced-motion: reduce)').matches;

/** Largest square that fits the element, clamped to the dial's design range. */
const useDialSize = () => {
  const ref = useRef<HTMLDivElement>(null);
  const [size, setSize] = useState(240);
  useLayoutEffect(() => {
    const el = ref.current;
    if (!el) return;
    const ro = new ResizeObserver(([e]) => {
      if (!e) return;
      const { width, height } = e.contentRect;
      setSize(Math.round(Math.max(160, Math.min(width - 24, height - 10, 300))));
    });
    ro.observe(el);
    return () => ro.disconnect();
  }, []);
  return [ref, size] as const;
};

interface Data {
  init: InitResponse;
  mode: Mode;
  play: PlayRecord | null;
  combo: Combo | null;
  stats: Stats;
  streak: StreakInfo;
  shelf: ShelfEntry[];
  flair: string | null;
}

const urlDate = (): DayKey | undefined => {
  const q = new URLSearchParams(location.search).get('date');
  return isPlayableDay(q) ? q : undefined;
};

export const App = () => {
  const [data, setData] = useState<Data | null>(null);
  const [slots, setSlots] = useState<(number | null)[]>(EMPTY);
  const [sel, setSel] = useState<number | null>(null);
  const [dial, setDial] = useState(0);
  const [busy, setBusy] = useState(false);
  const [pulled, setPulled] = useState(false);
  const [phase, setPhase] = useState<Phase>('play');
  const [doorOpen, setDoorOpen] = useState(false);
  const [revealKey, setRevealKey] = useState(0);
  const [drawer, setDrawer] = useState<Drawer>(null);
  const [muted, setMutedState] = useState(sfx.isMuted());
  const [toast, setToast] = useState<string | null>(null);
  const [shake, setShake] = useState(false);
  const [hint, setHint] = useState<'dial' | 'read' | null>(null);
  const dialRef = useRef<SafeDialHandle>(null);
  const [dialBox, dialSize] = useDialSize();

  const load = useCallback(async (date?: DayKey) => {
    const { init, mode } = await loadInit(date);
    setData({ init, mode, play: init.play, combo: init.combo, stats: init.stats, streak: init.streak, shelf: init.shelf, flair: null });
    const locks = lockedPins(init.play?.attempts ?? []);
    const saved = loadSlots(init.date) ?? EMPTY;
    setSlots(saved.map((v, i) => locks[i] ?? v));
    setSel(null);
    setRevealKey(0);
    setDoorOpen(false);
    setPhase(init.play && init.play.status !== 'playing' ? 'done' : 'play');
    setHint(!seenHint('dial') ? 'dial' : null);
  }, []);

  useEffect(() => {
    const pending = takePending();
    void load(pending.date ?? urlDate());
    if (pending.drawer) setDrawer(pending.drawer);
  }, [load]);

  useEffect(() => {
    if (!toast) return;
    const t = setTimeout(() => setToast(null), 2600);
    return () => clearTimeout(t);
  }, [toast]);

  const attempts = data?.play?.attempts ?? [];
  const locks = lockedPins(attempts);
  const firstEmpty = [0, 1, 2].find((i) => locks[i] === null && slots[i] === null) ?? null;
  const active = sel !== null && locks[sel] === null ? sel : firstEmpty;
  const status = data?.play?.status ?? 'playing';
  const finished = status !== 'playing';
  const ready = active === null && !finished;

  const persist = (s: (number | null)[]) => {
    setSlots(s);
    if (data) saveSlots(data.init.date, s);
  };

  const pull = async () => {
    if (!data || busy) return;
    const guess = [0, 1, 2].map((i) => locks[i] ?? slots[i]) as unknown as Combo;
    if (guess.some((v) => v === null)) return;
    setBusy(true);
    setPulled(true);
    sfx.lever();
    const [out] = await Promise.all([crack(data.mode, data.init.date, guess), wait(320)]);
    setPulled(false);
    if (!out.ok) {
      setBusy(false);
      setToast(out.message);
      return;
    }
    const r = out.res;
    const prevLocks = locks;
    setData((d) => (d ? { ...d, play: r.play, combo: r.combo, stats: r.stats, streak: r.streak, shelf: r.shelf, flair: r.flair } : d));
    setRevealKey((k) => k + 1);
    r.attempt.pins.forEach((p, i) => {
      setTimeout(() => (p.status === 'locked' ? (prevLocks[i] === null ? sfx.ping() : sfx.pinTap('hot')) : sfx.pinTap(p.status)), 140 + i * 170);
    });
    await wait(820);
    if (r.play.status === 'cracked') {
      sfx.vaultOpen();
      setPhase('opening');
      requestAnimationFrame(() => requestAnimationFrame(() => setDoorOpen(true)));
      await wait(reducedMotion() ? 200 : 1850);
      setPhase('done');
    } else {
      sfx.thud();
      setShake(true);
      setTimeout(() => setShake(false), 320);
      const newLocks = lockedPins(r.play.attempts);
      persist(newLocks.map((v) => v));
      if (r.play.status === 'locked') {
        await wait(650);
        setPhase('done');
      } else if (!seenHint('read')) {
        setHint('read');
      }
    }
    setBusy(false);
  };

  const primary = () => {
    if (!data || busy || finished || drawer) return;
    sfx.unlockAudio();
    if (active !== null) {
      const v = dialRef.current?.value() ?? dial;
      const next = [...slots];
      next[active] = v;
      persist(next);
      setSel(null);
      sfx.setPin();
      if (hint === 'dial') {
        markHint('dial');
        setHint(null);
      }
      return;
    }
    if (hint === 'read') {
      markHint('read');
      setHint(null);
    }
    void pull();
  };

  const unsetLast = () => {
    if (busy || finished) return;
    const i = [2, 1, 0].find((k) => locks[k] === null && slots[k] !== null);
    if (i === undefined) return;
    const next = [...slots];
    next[i] = null;
    persist(next);
    setSel(i);
    sfx.unsetPin();
  };

  const selectPin = (i: number) => {
    if (busy || finished || locks[i] !== null) return;
    sfx.unlockAudio();
    if (slots[i] !== null) {
      const next = [...slots];
      next[i] = null;
      persist(next);
      sfx.unsetPin();
    }
    setSel(i);
  };

  const nudge = (n: number) => {
    sfx.unlockAudio();
    dialRef.current?.nudge(n);
  };

  const toggleMute = () => {
    sfx.setMuted(!muted);
    setMutedState(!muted);
  };

  // Keyboard: arrows turn the dial (Shift = 5), Enter/Space set or pull, Backspace unsets, M mutes.
  const keyRef = useRef<(e: KeyboardEvent) => void>(() => {});
  keyRef.current = (e: KeyboardEvent) => {
    if (e.key === 'Escape') return setDrawer(null);
    if (drawer) return;
    const step = e.shiftKey ? 5 : 1;
    if (e.key === 'ArrowRight' || e.key === 'ArrowUp') {
      e.preventDefault();
      nudge(step);
    } else if (e.key === 'ArrowLeft' || e.key === 'ArrowDown') {
      e.preventDefault();
      nudge(-step);
    } else if ((e.key === 'Enter' || e.key === ' ') && !(e.target instanceof HTMLButtonElement)) {
      e.preventDefault();
      primary();
    } else if (e.key === 'Backspace') {
      unsetLast();
    } else if (e.key === 'm' || e.key === 'M') {
      toggleMute();
    }
  };
  useEffect(() => {
    const h = (e: KeyboardEvent) => keyRef.current(e);
    window.addEventListener('keydown', h);
    return () => window.removeEventListener('keydown', h);
  }, []);

  const pickDay = (d: DayKey, _e: MouseEvent<HTMLButtonElement>) => {
    setDrawer(null);
    if (data && d === data.init.date) return;
    void load(d);
  };

  if (!data) {
    return <div className="alu grid h-screen w-screen place-items-center font-mono text-[12px] tracking-[0.2em] text-etch">OPENING VAULT</div>;
  }

  const { init } = data;
  const vault = vaultForNumber(init.number);
  const last = attempts[attempts.length - 1] ?? null;
  const showInterior = status === 'cracked' && phase !== 'play';
  const caption = finished ? (status === 'cracked' ? 'OPEN' : 'SEALED') : active !== null ? `PIN ${active + 1}` : 'PULL';

  const panel = (
    <div className={`alu relative flex h-full w-full flex-col overflow-hidden ${shake ? 'shake' : ''}`}>
      <Hud
        number={init.number}
        attempts={attempts}
        cracked={status === 'cracked'}
        muted={muted}
        onArchive={() => setDrawer('archive')}
        onShelf={() => setDrawer('shelf')}
        onMute={toggleMute}
      />
      <section className="mx-auto w-full max-w-[460px] flex-none px-3 pt-2.5">
        <TumblerPins slots={slots} locks={locks} active={finished ? null : active} live={dial} last={last} revealKey={revealKey} onSelect={selectPin} />
        <div className="mt-2.5">
          <AttemptTape attempts={attempts} highlight={revealKey > 0} />
        </div>
      </section>
      <section ref={dialBox} className="spot relative grid min-h-0 flex-1 place-items-center">
        <SafeDial ref={dialRef} size={dialSize} caption={caption} disabled={finished || busy} onChange={setDial} />
        {hint && !finished && (
          <p className="fade-in masking pointer-events-none absolute left-1/2 top-1.5 z-10 -translate-x-1/2 whitespace-nowrap">
            {hint === 'dial' ? 'Turn the dial, then set the pin.' : 'Amber is within 3. Brass is within 8.'}
          </p>
        )}
        {toast && (
          <p className="fade-in absolute bottom-2 left-1/2 -translate-x-1/2 rounded-[3px] border-[1.5px] border-ink bg-bezel px-3 py-1 font-mono text-[11px] text-plate" role="status">
            {toast}
          </p>
        )}
      </section>
      <Controls mode={ready ? 'crack' : 'set'} active={active} busy={busy} disabled={finished} pulled={pulled} onNudge={nudge} onPrimary={primary} />
      {/* door bolts: retract before the swing */}
      {[0.3, 0.55, 0.8].map((y) => (
        <span key={y} className="bolt bolt-r pointer-events-none absolute right-0 h-[14px] w-[10px] rounded-l-[3px] border-[1.5px] border-r-0 border-ink bg-brass" style={{ top: `${y * 100}%` }} />
      ))}
      {[0.3, 0.8].map((y) => (
        <span key={y} className="pointer-events-none absolute left-0 h-[30px] w-[5px] rounded-r-[2px] border-[1.5px] border-l-0 border-ink bg-[#9a958b]" style={{ top: `${y * 100}%` }} />
      ))}
    </div>
  );

  const card = finished && data.play && (
    <EndCard
      date={init.date}
      todayKey={init.today}
      number={init.number}
      vault={vault}
      play={data.play}
      combo={data.combo}
      stats={data.stats}
      streak={data.streak}
      flair={data.flair}
      onShare={() => shareToThread(data.mode, init.date)}
      onSubscribe={() => subscribe(data.mode)}
      onShelf={() => setDrawer('shelf')}
      onArchive={() => setDrawer('archive')}
    />
  );

  return (
    <div className="door-stage relative h-screen w-screen overflow-hidden">
      {showInterior ? (
        <>
          {/* the vault's interior, revealed as the door swings */}
          <div
            className="absolute inset-0 flex items-center justify-center p-3"
            style={{
              background:
                'radial-gradient(ellipse at 50% 0%, rgb(226 181 74 / .22), transparent 60%), repeating-linear-gradient(0deg, transparent 0 46px, rgb(0 0 0 / .35) 46px 48px, rgb(255 255 255 / .04) 48px 49px), linear-gradient(180deg,#2b2e33,#17181b)',
            }}
          >
            {phase === 'done' && card}
          </div>
          {phase === 'opening' && (
            <div className="door absolute inset-0" data-open={doorOpen}>
              {panel}
            </div>
          )}
        </>
      ) : (
        <>
          {panel}
          {finished && phase === 'done' && (
            <div className="fade-in absolute inset-0 z-20 flex items-center justify-center bg-[#141517]/55 p-3">
              {card}
            </div>
          )}
        </>
      )}
      {drawer === 'shelf' && <TrophyShelf shelf={data.shelf} todayKey={init.today} onClose={() => setDrawer(null)} />}
      {drawer === 'archive' && (
        <Archive todayKey={init.today} current={init.date} history={{ ...init.history, ...(data.play ? { [init.date]: data.play.status } : {}) }} onPick={pickDay} onClose={() => setDrawer(null)} />
      )}
    </div>
  );
};
