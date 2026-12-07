/** Overlays: How to play, the Archive drawer, and the end-of-day result card. */
import { useEffect, useMemo, useState, type ReactNode } from 'react';
import { MAX_GUESSES, type InitResponse, type PlayRecord, type Stats, type StreakInfo } from '../../shared/api';
import { EXAMPLES } from '../../shared/data/examples.data';
import { addDays, boardNumber, dayLabel, EPOCH, msUntilNextDay } from '../../shared/dates';
import { decodeInk } from '../../shared/ink';
import { CloseIcon } from './Icons';
import { Drafting } from './Drafting';
import { Pill } from './Guesses';

const Modal = ({ title, onClose, children, wide }: { title: string; onClose: () => void; children: ReactNode; wide?: boolean }) => {
  useEffect(() => {
    const k = (e: KeyboardEvent) => e.key === 'Escape' && onClose();
    window.addEventListener('keydown', k);
    return () => window.removeEventListener('keydown', k);
  }, [onClose]);
  return (
    <div className="scrim absolute inset-0 z-40 flex items-start justify-center overflow-y-auto p-3 pt-[52px]" onClick={onClose}>
      <section
        role="dialog"
        aria-modal="true"
        aria-label={title}
        className={`sheet sheet-in relative w-full ${wide ? 'max-w-[460px]' : 'max-w-[420px]'} rounded-[6px] p-5`}
        onClick={(e) => e.stopPropagation()}
      >
        <header className="mb-3 flex items-center justify-between">
          <h2 className="text-[17px] font-semibold tracking-[-0.01em]">{title}</h2>
          <button type="button" className="tool -mr-1.5 border-transparent" onClick={onClose} aria-label="Close">
            <CloseIcon />
          </button>
        </header>
        {children}
      </section>
    </div>
  );
};

export const HowTo = ({ onClose }: { onClose: () => void }) => {
  const ink = useMemo(() => decodeInk(EXAMPLES['a whale on wheels'] ?? ''), []);
  return (
    <Modal title="How to play" onClose={onClose} wide>
      <div className="grid grid-cols-[132px_1fr] gap-4">
        <div className="relative">
          <Drafting size={132} ink={ink} playKey={1} ghost={null} showGhost={false} />
          <p className="mono mt-1.5 text-center text-[10.5px] text-pencil">“a whale on wheels”</p>
        </div>
        <ol className="space-y-2.5 text-[14px] leading-snug text-graphite">
          <li>
            <b className="text-ink">A small AI holds a pen.</b> PenGPT was given a short prompt and drew today’s sketch, one stroke at a time.
          </li>
          <li>
            <b className="text-ink">Guess the prompt</b> in 2–5 words. You get 5 tries.
          </li>
          <li>
            Each guess gets a <b className="text-ink">similarity score</b>, measured by the same text reader that steers PenGPT’s pen.
          </li>
        </ol>
      </div>
      <div className="mt-4 space-y-2 border-t border-rule pt-3.5">
        <div className="grid grid-cols-[1fr_auto] items-center gap-3 text-[13.5px]">
          <span>a fish on a skateboard</span>
          <Pill score={38} />
          <span>a whale</span>
          <Pill score={69} />
          <span>whale with wheels</span>
          <Pill score={97} />
        </div>
        <p className="pt-1 text-[13px] leading-snug text-graphite">
          <span className="font-medium text-ghost">Vermilion dashes</span> show the first strokes PenGPT draws for <i>your</i> guess, laid over the
          target, so you can see where its pen goes differently. Hints unlock after guesses 2 and 3. An exact match or 95% wins.
        </p>
      </div>
      <p className="mt-3.5 text-[11.5px] leading-snug text-pencil">
        Every sketch is real output from <span className="text-graphite">PenGPT</span> by Sam Greydanus (github.com/greydanus/pengpt, Apache-2.0).
        A new one is plotted every day at 00:00 UTC.
      </p>
      <button type="button" className="btn-ink mt-4 h-[42px] w-full text-[15px]" onClick={onClose}>
        Start guessing
      </button>
    </Modal>
  );
};

export const Archive = ({
  todayKey,
  current,
  history,
  practiceCount,
  onPick,
  onClose,
}: {
  todayKey: string;
  current: string;
  history: Record<string, 'won' | 'lost'>;
  practiceCount: number;
  onPick: (key: string) => void;
  onClose: () => void;
}) => {
  const days: string[] = [];
  for (let d = todayKey; d >= EPOCH && days.length < 21; d = addDays(d, -1)) days.push(d);
  const mark = (k: string) => (history[k] === 'won' ? 'solved' : history[k] === 'lost' ? 'missed' : '');
  const Row = ({ k, title, sub }: { k: string; title: string; sub: string }) => (
    <li>
      <button
        type="button"
        onClick={() => onPick(k)}
        className={`grid w-full grid-cols-[1fr_auto] items-center gap-2 rounded-[5px] border px-3 py-2 text-left ${k === current ? 'border-ink' : 'border-rule hover:border-[#A1A1AA]'}`}
      >
        <span>
          <span className="mono text-[13px] font-medium">{title}</span>
          <span className="ml-2 text-[12.5px] text-pencil">{sub}</span>
        </span>
        <span className={`text-[12px] font-medium ${history[k] === 'won' ? 'text-[#047857]' : 'text-pencil'}`}>{mark(k) || 'open'}</span>
      </button>
    </li>
  );
  return (
    <Modal title="Archive" onClose={onClose}>
      <h3 className="mb-1.5 text-[12.5px] font-medium text-pencil">Practice sketches</h3>
      <ul className="grid grid-cols-2 gap-1.5">
        {Array.from({ length: practiceCount }, (_, i) => (
          <Row key={i} k={`practice-${i + 1}`} title={`P${i + 1}`} sub={i < 2 ? 'warm-up' : i < 5 ? 'scene' : 'strange'} />
        ))}
      </ul>
      <h3 className="mb-1.5 mt-4 text-[12.5px] font-medium text-pencil">Daily sketches</h3>
      <ul className="max-h-[230px] space-y-1.5 overflow-y-auto pr-1">
        {days.map((d) => (
          <Row key={d} k={d} title={`#${String(boardNumber(d)).padStart(3, '0')}`} sub={d === todayKey ? 'today' : dayLabel(d)} />
        ))}
      </ul>
    </Modal>
  );
};

const useCountdown = () => {
  const [ms, setMs] = useState(msUntilNextDay());
  useEffect(() => {
    const t = setInterval(() => setMs(msUntilNextDay()), 1000);
    return () => clearInterval(t);
  }, []);
  const s = Math.floor(ms / 1000);
  return [Math.floor(s / 3600), Math.floor((s % 3600) / 60), s % 60].map((n) => String(n).padStart(2, '0')).join(':');
};

const solvedRate = (stats: Stats) => (stats.players ? Math.round((100 * stats.wins) / stats.players) : null);

export const ResultCard = ({
  init,
  play,
  reveal,
  stats,
  streak,
  mode,
  onReplay,
  onShowGuesses,
  onShare,
  onSubscribe,
  onArchive,
  height,
}: {
  init: InitResponse;
  play: PlayRecord;
  reveal: string;
  stats: Stats;
  streak: StreakInfo;
  mode: 'reddit' | 'local';
  onReplay: () => void;
  onShowGuesses: () => void;
  onShare: () => void;
  onSubscribe: () => void;
  onArchive: () => void;
  height: number;
}) => {
  const countdown = useCountdown();
  const won = play.status === 'won';
  const practice = init.puzzle.practice;
  const rate = solvedRate(stats);
  const best = Math.max(0, ...play.guesses.map((g) => g.score));
  return (
    <section className="sheet-in flex flex-col justify-between" style={{ height }} aria-live="polite">
      <div>
        <p className="text-[13px] font-medium" style={{ color: won ? '#047857' : '#71717A' }}>
          {won ? `Unprompted in ${play.guesses.length}/${MAX_GUESSES}` : `Closest guess: ${best}%`}
        </p>
        <p className="mt-0.5 text-[12px] text-pencil">PenGPT was told to draw</p>
        <p className="mt-0.5 text-[21px] font-semibold leading-tight tracking-[-0.015em]">“{reveal}”</p>
      </div>
      {!practice && (
        <dl className="mono grid grid-cols-4 gap-2 text-center">
          {[
            ['streak', streak.current],
            ['best', streak.best],
            ['players', stats.players],
            ['solved', rate === null ? '–' : `${rate}%`],
          ].map(([k, v]) => (
            <div key={k} className="rounded-[4px] border border-rule bg-sheet py-1">
              <dt className="text-[10px] uppercase tracking-[0.06em] text-pencil">{k}</dt>
              <dd className="text-[15px] font-bold">{v}</dd>
            </div>
          ))}
        </dl>
      )}
      <div className="flex flex-wrap items-center gap-1.5">
        <button type="button" className="btn-line h-[34px] px-3 text-[13.5px]" onClick={onReplay}>
          Replay the drawing
        </button>
        <button type="button" className="btn-line h-[34px] px-3 text-[13.5px]" onClick={onShowGuesses}>
          My guesses
        </button>
        {mode === 'reddit' && !practice && (
          <button type="button" className="btn-ink h-[34px] px-3 text-[13.5px]" onClick={onShare} disabled={play.shared}>
            {play.shared ? 'Posted' : 'Post my result'}
          </button>
        )}
        <button type="button" className="btn-line h-[34px] px-3 text-[13.5px]" onClick={onArchive}>
          {practice ? 'More practice' : 'Practice'}
        </button>
      </div>
      <p className="flex items-center justify-between text-[12px] text-pencil">
        <span>
          Next sketch in <span className="mono text-graphite">{countdown}</span>
        </span>
        {mode === 'reddit' && (
          <button type="button" className="underline decoration-dotted underline-offset-2 hover:text-ink" onClick={onSubscribe}>
            Join for a daily reminder
          </button>
        )}
      </p>
    </section>
  );
};
