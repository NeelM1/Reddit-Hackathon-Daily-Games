/**
 * The expanded game. Phases: deal (the display rolls to today's target while the cards rise out
 * of their slots) → play (tap tile, sign, tile; every answer becomes a hand-written card) →
 * done (one scorecard over the board).
 */
import { useCallback, useEffect, useMemo, useRef, useState, type MouseEvent } from 'react';
import type { DeclareResponse, InitResponse } from '../shared/api';
import { type DayKey } from '../shared/dates';
import { applyMove, replay, TIERS, type Move } from '../shared/puzzle';
import { clockText, glyph } from '../shared/share';
import { OPS, type Op } from '../shared/solver';
import { TargetScreen, TileRow, Workings, type TileKind } from './components/Board';
import { Archive, Rules, ScoreCard } from './components/Sheets';
import { clearDraft, declare, loadDraft, loadInit, markHint, saveDraft, seenHint, shareToThread, subscribe, takePending, type Mode } from './lib/api';
import { isMuted, setMuted, sfx } from './lib/audio';

type Phase = 'loading' | 'deal' | 'play' | 'sending' | 'done';

const Clock = ({ startedAt, frozen }: { startedAt: number | null; frozen: number | null }) => {
  const [, setT] = useState(0);
  useEffect(() => {
    if (frozen !== null || startedAt === null) return;
    const t = setInterval(() => setT((x) => x + 1), 500);
    return () => clearInterval(t);
  }, [startedAt, frozen]);
  const ms = frozen ?? (startedAt === null ? 0 : Date.now() - startedAt);
  return (
    <span className="tnum text-[17px] font-semibold text-[#dfe8ff]" aria-label={`Clock ${clockText(ms)}`}>
      {clockText(ms)}
    </span>
  );
};

export const App = () => {
  const [date, setDate] = useState<DayKey | undefined>(() => takePending().date ?? new URLSearchParams(location.search).get('date') ?? undefined);
  const [init, setInit] = useState<InitResponse | null>(null);
  const [mode, setMode] = useState<Mode>('local');
  const [phase, setPhase] = useState<Phase>('loading');
  const [moves, setMoves] = useState<Move[]>([]);
  const [picked, setPicked] = useState<number | null>(null);
  const [op, setOp] = useState<Op | null>(null);
  const [startedAt, setStartedAt] = useState<number | null>(null);
  const [note, setNote] = useState<{ text: string; key: number } | null>(null);
  const [shake, setShake] = useState<{ slot: number; key: number } | null>(null);
  const [armed, setArmed] = useState(false);
  const [hit, setHit] = useState(false);
  const [result, setResult] = useState<DeclareResponse | null>(null);
  const [cardOpen, setCardOpen] = useState(false);
  const [sheet, setSheet] = useState<'rules' | 'archive' | null>(null);
  const [muted, setMute] = useState(isMuted());
  const [firstHint, setFirstHint] = useState(() => !seenHint('first'));
  const autoDeclare = useRef<ReturnType<typeof setTimeout> | null>(null);

  /* ── load (and reload when a past board is picked) ── */
  useEffect(() => {
    let live = true;
    setPhase('loading');
    setResult(null);
    setCardOpen(false);
    setPicked(null);
    setOp(null);
    setNote(null);
    setHit(false);
    void loadInit(date).then(({ init: i, mode: m }) => {
      if (!live) return;
      setInit(i);
      setMode(m);
      if (i.play) {
        setMoves(i.play.moves);
        setPhase('done');
        setCardOpen(true);
        return;
      }
      const draft = loadDraft(i.date);
      if (draft && replay(i.tiles, draft.moves).ok) {
        setMoves(draft.moves);
        setStartedAt(draft.startedAt);
        setPhase('play');
      } else {
        setMoves([]);
        setStartedAt(null);
        setPhase('deal');
      }
    });
    return () => {
      live = false;
    };
  }, [date]);

  /* ── derived board state ── */
  const board = useMemo(() => {
    if (!init) return null;
    const run = replay(init.tiles, moves);
    if (!run.ok) return null;
    const kinds: TileKind[] = init.tiles.map(() => 'dealt');
    for (const m of moves) kinds[m.a] = 'made';
    return { slots: run.slots, steps: run.steps, kinds };
  }, [init, moves]);

  const declareSlot = useMemo(() => {
    if (!board || !init) return null;
    if (picked !== null) return picked;
    let best: number | null = null;
    board.slots.forEach((n, i) => {
      if (n === null) return;
      const b = best === null ? null : board.slots[best]!;
      if (b === null || Math.abs(n - init.target) < Math.abs(b - init.target)) best = i;
    });
    return best;
  }, [board, init, picked]);

  const say = (text: string) => setNote({ text, key: Date.now() });

  const persist = useCallback(
    (next: Move[], started: number | null) => {
      if (init && started !== null) saveDraft(init.date, { moves: next, startedAt: started });
    },
    [init],
  );

  /* ── the deal ── */
  const onLanded = () => {
    sfx.land();
    const t = Date.now();
    setStartedAt(t);
    persist([], t);
    setTimeout(() => setPhase((p) => (p === 'deal' ? 'play' : p)), 520);
  };

  /* ── declaring ── */
  const doDeclare = useCallback(
    async (slot: number, list: Move[]) => {
      if (!init) return;
      setPhase('sending');
      setArmed(false);
      sfx.buzzer();
      const ms = startedAt === null ? 0 : Date.now() - startedAt;
      const out = await declare(mode, init.date, list, slot, ms);
      if (!out.ok) {
        say(out.message);
        setPhase('play');
        return;
      }
      clearDraft(init.date);
      setResult(out.res);
      setInit({ ...init, play: out.res.play, solution: out.res.solution, stats: out.res.stats, streak: out.res.streak, history: out.res.history });
      setPhase('done');
      setTimeout(() => setCardOpen(true), out.res.play.distance === 0 ? 700 : 350);
    },
    [init, mode, startedAt],
  );

  const playing = phase === 'play';

  /* ── taps ── */
  const tapTile = (i: number) => {
    if (!playing || !board) return;
    sfx.tap();
    setArmed(false);
    if (picked === null) return setPicked(i);
    if (picked === i) {
      setPicked(null);
      setOp(null);
      return;
    }
    if (op === null) return setPicked(i);
    const move: Move = { a: picked, op, b: i };
    const r = applyMove(board.slots, move);
    if (!r.ok) {
      sfx.nope();
      setShake({ slot: i, key: Date.now() });
      say(r.reason);
      return;
    }
    const next = [...moves, move];
    setMoves(next);
    persist(next, startedAt);
    setOp(null);
    setPicked(picked);
    setNote(null);
    if (firstHint) {
      markHint('first');
      setFirstHint(false);
    }
    sfx.write();
    if (init && r.step.r === init.target) {
      setHit(true);
      sfx.exact();
      setPhase('sending');
      autoDeclare.current = setTimeout(() => void doDeclare(picked, next), 1100);
    }
  };

  const tapOp = (o: Op) => {
    if (!playing) return;
    setArmed(false);
    if (picked === null) {
      sfx.nope();
      say('Tap a tile first, then the sign.');
      return;
    }
    sfx.op();
    setOp(op === o ? null : o);
  };

  const undo = () => {
    if (!playing || !moves.length) return;
    sfx.undo();
    const next = moves.slice(0, -1);
    setMoves(next);
    persist(next, startedAt);
    setPicked(null);
    setOp(null);
    setArmed(false);
    setNote(null);
  };

  const startOver = () => {
    if (!playing || !moves.length) return;
    sfx.undo();
    setMoves([]);
    persist([], startedAt);
    setPicked(null);
    setOp(null);
    setArmed(false);
    setNote(null);
  };

  const tapDeclare = () => {
    if (!playing || declareSlot === null || !board || !init) return;
    const v = board.slots[declareSlot]!;
    if (v !== init.target && !armed) {
      // Declaring is final, so a miss takes a second tap.
      sfx.op();
      setArmed(true);
      setTimeout(() => setArmed(false), 3500);
      return;
    }
    void doDeclare(declareSlot, moves);
  };

  /* ── keyboard (desktop) ── */
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (sheet || cardOpen) return;
      const k = e.key;
      if (k >= '1' && k <= '6') {
        const i = Number(k) - 1;
        if (board?.slots[i] != null) tapTile(i);
      } else if (k === '+') tapOp('+');
      else if (k === '-') tapOp('-');
      else if (k === '*' || k === 'x') tapOp('×');
      else if (k === '/') tapOp('÷');
      else if (k === 'Backspace') undo();
      else if (k === 'Enter') tapDeclare();
      else if (k === 'Escape') {
        setPicked(null);
        setOp(null);
      } else return;
      e.preventDefault();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  });

  useEffect(() => () => void (autoDeclare.current && clearTimeout(autoDeclare.current)), []);

  if (!init || !board) {
    return (
      <div className="frame grid h-full place-items-center">
        <TargetScreen value={null} />
      </div>
    );
  }

  const play = init.play;
  const declaredValue = declareSlot === null ? null : board.slots[declareSlot]!;
  const away = declaredValue === null ? null : Math.abs(declaredValue - init.target);
  const pending = playing && picked !== null && board.slots[picked] != null ? { a: board.slots[picked]!, op } : null;
  const dealing = phase === 'deal';
  const done = phase === 'done';
  const shownSteps = done && play ? play.steps : board.steps;

  const openArchiveDay = (d: DayKey, _e: MouseEvent<HTMLButtonElement>) => {
    setSheet(null);
    if (d !== init.date) setDate(d);
    else if (play) setCardOpen(true);
  };

  return (
    <div className="frame relative mx-auto flex h-full max-w-[560px] flex-col">
      {/* header strip on the set surround */}
      <header className="flex h-[50px] flex-none items-center justify-between gap-2 pl-4 pr-1.5">
        <div className="flex min-w-0 items-baseline gap-2">
          <h1 className="text-[21px] font-bold tracking-[0.01em] text-white">Tallyboard</h1>
          <span className="truncate text-[14px] font-medium text-[#a9bbea]">
            #{init.number} {TIERS[init.tier].name}
          </span>
        </div>
        <div className="flex flex-none items-center">
          <Clock startedAt={startedAt} frozen={play ? play.ms : dealing ? 0 : null} />
          <button
            type="button"
            className="ml-1 grid h-11 w-11 place-items-center text-[#dfe8ff]"
            aria-label={muted ? 'Sound off' : 'Sound on'}
            onClick={() => {
              setMuted(!muted);
              setMute(!muted);
            }}
          >
            <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
              <path d="M4 9h4l5-4v14l-5-4H4z" fill="currentColor" />
              {muted ? <path d="M17 9l5 6M22 9l-5 6" /> : <path d="M17 8.5a5 5 0 010 7M19.5 6a8.5 8.5 0 010 12" />}
            </svg>
          </button>
          <button type="button" className="grid h-11 w-11 place-items-center text-[19px] font-bold text-[#dfe8ff]" aria-label="How to play" onClick={() => setSheet('rules')}>
            ?
          </button>
        </div>
      </header>

      {/* the panel: display + tiles */}
      <section className="panel relative flex-none px-[clamp(12px,4vw,22px)] pb-[clamp(12px,3.5vw,18px)] pt-[clamp(12px,3.5vw,18px)]">
        <div className="screw absolute bottom-[18px] left-[7px] hidden min-[400px]:block" />
        <div className="screw absolute right-[7px] top-[10px] hidden min-[400px]:block" />
        <div className="flex justify-center">
          <TargetScreen value={init.target} rolling={dealing} hit={hit} onLanded={onLanded} />
        </div>
        <div className="mt-[clamp(12px,3.6vw,20px)]">
          <TileRow
            slots={board.slots}
            kinds={board.kinds}
            picked={playing || phase === 'sending' ? picked : null}
            declareSlot={playing ? declareSlot : null}
            dealing={dealing}
            shake={shake}
            disabled={!playing}
            onTap={tapTile}
          />
        </div>
      </section>

      {/* the working board */}
      <section className="min-h-0 flex-1 px-2.5 pt-2.5">
        <Workings
          steps={shownSteps}
          pending={pending}
          target={init.target}
          hint={playing && firstHint ? 'Tap a tile, then a sign, then another tile. Every answer becomes a new card.' : null}
          note={note?.text ?? (armed && away !== null ? `Declare ${declaredValue}? That’s ${away} away. Tap again to lock it in.` : null)}
          noteKey={note?.key ?? (armed ? 1 : 0)}
        >
          {done && play && !cardOpen && (
            <p className="hand absolute inset-x-0 bottom-3 text-center text-[20px] font-bold text-redpen">
              Declared {play.declared} for {play.points} points
            </p>
          )}
        </Workings>
      </section>

      {/* the tray */}
      <footer className="flex-none px-2.5 pb-[max(12px,env(safe-area-inset-bottom))] pt-3">
        {done ? (
          <div className="grid grid-cols-[1fr_auto] gap-2.5">
            <button type="button" className="buzzer h-[54px] text-[18px]" onClick={() => setCardOpen(true)}>
              See your scorecard
            </button>
            <button type="button" className="traykey h-[54px] px-4" onClick={() => setSheet('archive')}>
              Past boards
            </button>
          </div>
        ) : (
          <>
            <div className="grid grid-cols-[repeat(4,1fr)_1.25fr] gap-2">
              {OPS.map((o) => (
                <button
                  key={o}
                  type="button"
                  className="opkey h-[52px] text-[30px] leading-none"
                  data-on={op === o}
                  aria-pressed={op === o}
                  aria-label={{ '+': 'Add', '-': 'Subtract', '×': 'Multiply', '÷': 'Divide' }[o]}
                  disabled={!playing}
                  onClick={() => tapOp(o)}
                >
                  {glyph(o)}
                </button>
              ))}
              <button type="button" className="traykey h-[52px]" disabled={!playing || !moves.length} onClick={undo}>
                Undo
              </button>
            </div>
            <div className="mt-3 grid grid-cols-[auto_1fr] gap-2">
              <button type="button" className="traykey h-[54px] px-3" disabled={!playing || !moves.length} onClick={startOver}>
                Start over
              </button>
              <button type="button" className="buzzer flex h-[54px] flex-col items-center justify-center leading-tight" disabled={!playing || declaredValue === null} onClick={tapDeclare}>
                <span className="text-[18px]">{armed ? `Lock in ${declaredValue}` : `Declare ${declaredValue ?? ''}`}</span>
                {away !== null && playing && (
                  <span className="text-[12.5px] font-semibold opacity-75">{away === 0 ? 'Dead on' : `${away} away`}</span>
                )}
              </button>
            </div>
          </>
        )}
      </footer>

      {done && play && cardOpen && init.solution && (
        <ScoreCard
          number={init.number}
          tier={init.tier}
          target={init.target}
          date={init.date}
          isToday={init.date === init.today}
          play={play}
          solution={init.solution}
          stats={init.stats}
          streak={init.streak}
          history={init.history}
          flair={result?.flair ?? null}
          onShare={() => shareToThread(mode, init.date)}
          onSubscribe={() => subscribe(mode)}
          onArchive={() => setSheet('archive')}
          onClose={() => setCardOpen(false)}
        />
      )}
      {sheet === 'rules' && <Rules onClose={() => setSheet(null)} />}
      {sheet === 'archive' && <Archive todayKey={init.today} current={init.date} history={init.history} onPick={openArchiveDay} onClose={() => setSheet(null)} />}
    </div>
  );
};
