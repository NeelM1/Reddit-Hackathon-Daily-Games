import { useEffect, useState, type MouseEvent } from 'react';
import type { MessageResponse, PlayRecord, Stats, StreakInfo } from '../../shared/api';
import { dayLabel, dayRange, EPOCH, msUntilNextDay, type DayKey } from '../../shared/dates';
import { puzzleFor, TIERS, verdictFor, type Tier } from '../../shared/puzzle';
import { percentile, seasonPoints } from '../../shared/service';
import { clockText, stepText } from '../../shared/share';
import type { Step } from '../../shared/solver';

/* ───────── result scorecard ───────── */

const useCountdown = () => {
  const [ms, setMs] = useState(msUntilNextDay());
  useEffect(() => {
    const t = setInterval(() => setMs(msUntilNextDay()), 1000);
    return () => clearInterval(t);
  }, []);
  const s = Math.floor(ms / 1000);
  return `${Math.floor(s / 3600)}:${String(Math.floor((s % 3600) / 60)).padStart(2, '0')}:${String(s % 60).padStart(2, '0')}`;
};

const BUCKETS = [10, 7, 5, 0] as const;

export const ScoreCard = ({
  number,
  tier,
  target,
  date,
  isToday,
  play,
  solution,
  stats,
  streak,
  history,
  flair,
  onShare,
  onSubscribe,
  onArchive,
  onClose,
}: {
  number: number;
  tier: Tier;
  target: number;
  date: DayKey;
  isToday: boolean;
  play: PlayRecord;
  solution: Step[];
  stats: Stats;
  streak: StreakInfo;
  history: Record<DayKey, number>;
  flair: string | null;
  onShare: () => Promise<MessageResponse>;
  onSubscribe: () => Promise<MessageResponse>;
  onArchive: () => void;
  onClose: () => void;
}) => {
  const next = useCountdown();
  const [note, setNote] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [shared, setShared] = useState(play.shared);
  const pct = percentile(stats, play);
  const total = Math.max(1, stats.dist.reduce((a, b) => a + b, 0));
  const top = Math.max(1, ...stats.dist);
  const mine = BUCKETS.indexOf(play.points as (typeof BUCKETS)[number]);
  const sameLength = play.distance === 0 && play.steps.length <= solution.length;

  const run = async (fn: () => Promise<MessageResponse>, after?: () => void) => {
    setBusy(true);
    const res = await fn();
    setNote(res.message);
    if (res.ok) after?.();
    setBusy(false);
  };

  return (
    <div className="absolute inset-0 z-30 flex items-end justify-center bg-[#0b1636]/55 px-2.5 pt-8" role="dialog" aria-label="Result">
      <div className="scorecard slideup relative mb-2.5 flex max-h-full w-full max-w-[440px] flex-col overflow-hidden">
        <div className="flex h-[46px] flex-none items-center justify-between px-4">
          <p className="text-[15px] font-semibold text-[#3a3f4f]">
            Board #{number}, {TIERS[tier].name}
          </p>
          <button type="button" onClick={onClose} className="-mr-2 grid h-11 w-11 place-items-center text-[26px] leading-none text-[#3a3f4f]" aria-label="Look at the board">
            ×
          </button>
        </div>

        <div className="min-h-0 flex-1 overflow-y-auto px-4 pb-4 pt-2">
          {/* headline */}
          <div className="flex items-center gap-4">
            <div className="relative grid h-[84px] w-[84px] flex-none place-items-center">
              <svg viewBox="0 0 100 100" className="penring absolute inset-0 h-full w-full" aria-hidden="true">
                <path d="M30,14 C52,2 88,12 92,44 C96,74 72,94 46,92 C18,90 4,68 8,44 C11,26 24,12 44,9" fill="none" stroke="var(--color-redpen)" strokeWidth="3.2" strokeLinecap="round" />
              </svg>
              <span className="hand text-[44px] font-bold leading-none text-redpen">{play.points}</span>
            </div>
            <div className="min-w-0">
              <p className="hand text-[30px] font-bold leading-[32px] text-ink">{verdictFor(play.distance)}</p>
              <p className="mt-1 text-[15px] leading-snug text-[#3a3f4f]">
                {play.distance === 0
                  ? `You made ${target} in ${clockText(play.ms)}.`
                  : `You declared ${play.declared}, ${play.distance} away from ${target}.`}
              </p>
              {pct !== null && <p className="mt-0.5 text-[14px] text-[#5b6070]">You outscored {pct}% of today’s players.</p>}
            </div>
          </div>

          {/* workings side by side */}
          <div className="mt-4 grid grid-cols-2 gap-3">
            <div>
              <p className="text-[13px] font-semibold text-[#5b6070]">Your working</p>
              <ol className="hand mt-0.5 text-[17px] font-bold leading-[26px] text-ink">
                {play.steps.length ? play.steps.map((s, i) => <li key={i} className="tnum whitespace-nowrap">{stepText(s)}</li>) : <li>Just the {play.declared}</li>}
              </ol>
            </div>
            <div>
              <p className="text-[13px] font-semibold text-[#5b6070]">{sameLength ? 'The board’s, same length' : 'The board’s shortest'}</p>
              <ol className="hand mt-0.5 text-[17px] font-bold leading-[26px] text-[#a1302a]">
                {solution.map((s, i) => (
                  <li key={i} className="tnum whitespace-nowrap">
                    {stepText(s)}
                  </li>
                ))}
              </ol>
            </div>
          </div>

          {/* today's spread */}
          <div className="mt-4">
            <p className="text-[13px] font-semibold text-[#5b6070]">
              Today’s scores, {stats.players} {stats.players === 1 ? 'player' : 'players'}
            </p>
            <div className="mt-1.5 grid grid-cols-4 items-end gap-2">
              {BUCKETS.map((b, i) => (
                <div key={b} className="flex flex-col items-center">
                  <span className="tnum text-[12px] text-[#5b6070]">{Math.round((100 * stats.dist[i]!) / total)}%</span>
                  <div className="mt-0.5 flex h-[46px] w-full items-end">
                    <div
                      className={`w-full rounded-t-[2px] ${i === mine ? 'bg-[#1d2ec4]' : 'bg-[#9fb3d6]'}`}
                      style={{ height: `${Math.max(6, (100 * stats.dist[i]!) / top)}%` }}
                    />
                  </div>
                  <span className={`mt-1 text-[13px] ${i === mine ? 'font-bold text-[#1d2ec4]' : 'text-[#3a3f4f]'}`}>{b} pts</span>
                </div>
              ))}
            </div>
          </div>

          {/* streak line */}
          <div className="mt-4 flex items-baseline justify-between gap-3 border-t border-[#d7d2c4] pt-3 text-[14.5px] text-[#2c3140]">
            <span>
              <b className="tnum text-[20px]">{streak.current}</b> day streak <span className="text-[#6a6f7d]">(best {streak.best})</span>
            </span>
            <span>
              <b className="tnum text-[20px]">{seasonPoints(history)}</b> points so far
            </span>
          </div>
          {flair && <p className="mt-1 text-[13px] text-[#5b6070]">Your flair now reads “{flair}”.</p>}

          <div className="mt-4 grid grid-cols-2 gap-2.5">
            <button
              type="button"
              className="buzzer h-12 text-[16px]"
              disabled={busy || shared}
              onClick={() => void run(onShare, () => setShared(true))}
            >
              {shared ? 'On the thread' : 'Post my working'}
            </button>
            <button type="button" className="h-12 rounded-[8px] border-2 border-[#1f2c6e] text-[16px] font-semibold text-[#1f2c6e]" disabled={busy} onClick={() => void run(onSubscribe)}>
              Join the subreddit
            </button>
          </div>
          {note && (
            <p className="mt-2 text-center text-[14px] text-[#3a3f4f]" role="status">
              {note}
            </p>
          )}
          <div className="mt-3 flex items-center justify-between text-[14.5px] text-[#2c3140]">
            <span className="tnum">{isToday ? `Next board in ${next}` : dayLabel(date)}</span>
            <button type="button" className="textlink -my-2 py-2" onClick={onArchive}>
              Past boards
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};

/* ───────── past boards ───────── */

export const Archive = ({
  todayKey,
  current,
  history,
  onPick,
  onClose,
}: {
  todayKey: DayKey;
  current: DayKey;
  history: Record<DayKey, number>;
  onPick: (d: DayKey, e: MouseEvent<HTMLButtonElement>) => void;
  onClose: () => void;
}) => {
  const days = dayRange(EPOCH, todayKey).reverse();
  return (
    <div className="absolute inset-0 z-40 flex items-end justify-center bg-[#0b1636]/60 px-2.5 pt-10" role="dialog" aria-label="Past boards">
      <div className="gridpaper slideup relative mb-2.5 flex max-h-full w-full max-w-[440px] flex-col overflow-hidden rounded-[3px] shadow-[0_18px_40px_rgb(0_0_0/0.5)]">
        <div className="flex flex-none items-center justify-between bg-paper/90 px-4 py-1.5">
          <h2 className="hand text-[26px] font-bold text-ink">Past boards</h2>
          <button type="button" onClick={onClose} className="-mr-2 grid h-11 w-11 place-items-center text-[26px] text-ink" aria-label="Close">
            ×
          </button>
        </div>
        <ul className="min-h-0 flex-1 overflow-y-auto px-3 pb-3">
          {days.map((d) => {
            const p = puzzleFor(d);
            const pts = history[d];
            return (
              <li key={d}>
                <button
                  type="button"
                  onClick={(e) => onPick(d, e)}
                  className={`flex min-h-[52px] w-full items-center gap-3 rounded-[3px] px-2 text-left ${d === current ? 'bg-[#dcd6ea]' : 'bg-paper/85'} mt-1.5`}
                >
                  <span className="screen grid h-9 w-[62px] flex-none place-items-center">
                    <span className="screen-digits tnum text-[22px]">{p.target}</span>
                  </span>
                  <span className="min-w-0 flex-1">
                    <span className="block text-[15px] font-semibold text-ink">
                      #{p.number} {TIERS[p.tier].name}
                    </span>
                    <span className="block text-[13px] text-[#5b5776]">{d === todayKey ? 'Today' : dayLabel(d)}</span>
                  </span>
                  <span className={`hand flex-none text-[20px] font-bold ${pts === undefined ? 'text-[#7d7898]' : 'text-redpen'}`}>
                    {pts === undefined ? 'Play' : `${pts} pts`}
                  </span>
                </button>
              </li>
            );
          })}
        </ul>
      </div>
    </div>
  );
};

/* ───────── the rules, on the board ───────── */

export const Rules = ({ onClose }: { onClose: () => void }) => (
  <div className="absolute inset-0 z-40 flex items-center justify-center bg-[#0b1636]/60 p-3" role="dialog" aria-label="How to play" onClick={onClose}>
    <div className="gridpaper slideup relative w-full max-w-[420px] rounded-[3px] px-6 pb-5 pt-9 shadow-[0_18px_40px_rgb(0_0_0/0.5)]" onClick={(e) => e.stopPropagation()}>
      <div className="pin absolute left-[22px] top-[13px]" />
      <div className="pin absolute right-[22px] top-[13px]" />
      <h2 className="hand text-[30px] font-bold leading-[34px] text-ink">Make the number</h2>
      <ul className="hand mt-1 space-y-0 text-[19px] font-bold leading-[34px] text-ink">
        <li>Tap a tile, a sign, then another tile.</li>
        <li>Each tile once. Answers become new tiles.</li>
        <li>No fractions, nothing below one.</li>
        <li>Declare when you’re as close as you can get.</li>
      </ul>
      <p className="hand mt-1 text-[19px] font-bold leading-[34px] text-redpen">Dead on 10. Within 5 gets 7. Within 10 gets 5.</p>
      <p className="mt-2 text-[14px] leading-snug text-[#45406a]">
        One board a day at 00:00 UTC. Monday is gentle, Sunday needs all six tiles, and Saturday swaps the big tiles for 12, 37, 62 and 87.
      </p>
      <button type="button" onClick={onClose} className="buzzer mt-4 h-12 w-full text-[17px]">
        Got it
      </button>
    </div>
  </div>
);
