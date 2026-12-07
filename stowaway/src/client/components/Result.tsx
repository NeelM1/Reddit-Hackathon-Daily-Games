import { useEffect, useMemo, useState } from 'react';
import { Check, Copy, Eye, EyeOff, Flame, Timer, Trophy, X } from 'lucide-react';
import type { LeaderboardEntry } from '../../shared/api';
import type { PackItem } from '../../shared/items';
import { describe, type Constraint, type RuleStatus } from '../../shared/engine/constraints';
import { msUntilNextSlot } from '../../shared/engine/dates';
import { buildBoard, sealedGaps, type Placement } from '../../shared/engine/geometry';
import { formatTime, shareText } from '../../shared/share';
import { Piece } from './Piece';
import { ruleIcon, Segs } from './Rules';
import { Suitcase } from './Suitcase';

interface Props {
  number: number;
  items: readonly PackItem[];
  constraints: readonly Constraint[];
  placements: readonly Placement[];
  solution: readonly Placement[] | null;
  passed: boolean;
  results: readonly RuleStatus[];
  elapsedMs: number;
  streak: number | null;
  rank: number | null;
  players: number;
  leaderboard: readonly LeaderboardEntry[];
  username: string | null;
  practice: boolean;
  canPostToThread: boolean;
  alreadyShared: boolean;
  onShare: () => Promise<string>;
  onRetry?: () => void;
  onBackToToday?: () => void;
}

const Countdown = () => {
  const [ms, setMs] = useState(msUntilNextSlot());
  useEffect(() => {
    const t = window.setInterval(() => setMs(msUntilNextSlot()), 1000);
    return () => window.clearInterval(t);
  }, []);
  const s = Math.floor(ms / 1000);
  const hh = String(Math.floor(s / 3600)).padStart(2, '0');
  const mm = String(Math.floor((s % 3600) / 60)).padStart(2, '0');
  const ss = String(s % 60).padStart(2, '0');
  return (
    <span className="tabular-nums">
      {hh}:{mm}:{ss}
    </span>
  );
};

export const Result = (p: Props) => {
  const [showSolution, setShowSolution] = useState(false);
  const [toast, setToast] = useState<string | null>(null);
  const [sharing, setSharing] = useState(false);
  const shown = showSolution && p.solution ? p.solution : p.placements;
  const byId = useMemo(() => new Map(p.items.map((i) => [i.id, i])), [p.items]);
  const gaps = useMemo(() => {
    if (showSolution || !p.constraints.some((c) => c.type === 'NO_SEALED_GAP')) return new Set<string>();
    return new Set(sealedGaps(buildBoard(p.items, p.placements).board).map(([r, c]) => `${r},${c}`));
  }, [showSolution, p.constraints, p.items, p.placements]);

  const failed = p.constraints.map((c, i) => ({ c, s: p.results[i] })).filter((x) => x.s !== 'satisfied');
  const held = p.constraints.length - failed.length;

  const flash = (m: string) => {
    setToast(m);
    window.setTimeout(() => setToast(null), 2600);
  };

  const copy = async () => {
    const text = shareText({
      number: p.number,
      passed: p.passed,
      elapsedMs: p.elapsedMs,
      streak: p.streak ?? 0,
      items: p.items,
      placements: p.placements,
    });
    try {
      await navigator.clipboard.writeText(text);
      flash('Copied to clipboard');
    } catch {
      flash('Copy blocked here. Try posting to the thread.');
    }
  };

  const share = async () => {
    setSharing(true);
    flash(await p.onShare());
    setSharing(false);
  };

  return (
    <div className="mx-auto grid w-full max-w-[1180px] grid-cols-1 gap-6 px-4 pb-10 md:grid-cols-[minmax(0,0.25fr)_minmax(320px,1.35fr)_minmax(280px,1fr)] md:gap-8 md:px-8">
      <div className="hidden md:block" />
      <section className="flex flex-col items-center">
        <h2 className="mb-1 flex items-center gap-2 self-start font-serif text-[34px] font-medium leading-none md:self-center">
          {p.passed ? 'Packed' : 'Not packed'}
          {p.passed ? (
            <Check size={26} className="text-forest" strokeWidth={2.4} />
          ) : (
            <X size={26} className="text-ink-faint" strokeWidth={1.6} />
          )}
        </h2>
        <p className="mb-4 self-start text-[14px] text-ink-soft md:self-center">
          {showSolution ? 'One way it all fits.' : p.passed ? 'Every rule held. Nicely done.' : `${held} of ${p.constraints.length} rules held.`}
        </p>
        <Suitcase marked={gaps}>
          {(m) =>
            shown.map((pl) => {
              const item = byId.get(pl.itemId);
              if (!item) return null;
              return (
                <div key={`${showSolution ? 's' : 'p'}-${pl.itemId}`} className="absolute animate-pop" style={{ left: pl.col * m.pitch, top: pl.row * m.pitch }}>
                  <Piece item={item} rot={pl.rot} cell={m.cell} gap={m.gap} />
                </div>
              );
            })
          }
        </Suitcase>
      </section>

      <section className="flex flex-col gap-4 md:pt-12">
        <ul className="flex flex-col">
          {(failed.length ? failed : p.constraints.map((c) => ({ c, s: 'satisfied' as RuleStatus }))).map(({ c, s }, i) => {
            const Icon = ruleIcon(c);
            const t = describe(c, p.items);
            return (
              <li key={i} className="flex items-start gap-3 border-t border-ink/10 py-3 text-[14px] leading-snug text-ink-soft">
                <Icon size={19} strokeWidth={1.6} className={`mt-px shrink-0 ${s === 'satisfied' ? 'text-forest' : 'text-brick'}`} />
                <span>
                  <Segs segs={s === 'satisfied' ? t.rule : t.fail} />
                </span>
              </li>
            );
          })}
        </ul>

        <div className="flex flex-wrap gap-x-5 gap-y-1.5 border-t border-ink/10 pt-3 font-mono text-[12px] uppercase tracking-[0.14em] text-ink-soft">
          <span className="flex items-center gap-1.5">
            <Timer size={13} /> {formatTime(p.elapsedMs)}
          </span>
          {p.streak !== null && (
            <span className="flex items-center gap-1.5">
              <Flame size={13} /> Streak {p.streak}
            </span>
          )}
          {p.rank !== null && (
            <span className="flex items-center gap-1.5">
              <Trophy size={13} /> #{p.rank}
              {p.players > 1 ? ` of ${p.players}` : ''}
            </span>
          )}
        </div>

        {p.practice ? (
          <>
            <button type="button" onClick={p.onRetry} className="h-12 rounded-2xl bg-ink font-mono text-[14px] tracking-[0.25em] text-cream hover:bg-ink/90">
              TRY AGAIN
            </button>
            <button
              type="button"
              onClick={p.onBackToToday}
              className="h-12 rounded-2xl border border-ink/15 font-mono text-[13px] tracking-[0.22em] text-ink-soft hover:bg-panel"
            >
              BACK TO LATEST
            </button>
          </>
        ) : (
          <>
            {p.canPostToThread ? (
              <button
                type="button"
                disabled={sharing || p.alreadyShared}
                onClick={() => void share()}
                className="h-12 rounded-2xl bg-ink font-mono text-[14px] tracking-[0.25em] text-cream transition-colors hover:bg-ink/90 disabled:bg-ink/50"
              >
                {p.alreadyShared ? 'SHARED' : sharing ? 'POSTING…' : 'SHARE TO THREAD'}
              </button>
            ) : null}
            <button
              type="button"
              onClick={() => void copy()}
              className={`flex h-12 items-center justify-center gap-2 rounded-2xl font-mono text-[13px] tracking-[0.22em] transition-colors ${
                p.canPostToThread ? 'border border-ink/15 text-ink-soft hover:bg-panel' : 'bg-ink text-cream hover:bg-ink/90'
              }`}
            >
              <Copy size={14} /> COPY RESULT
            </button>
          </>
        )}
        {p.solution && (
          <button
            type="button"
            onClick={() => setShowSolution((v) => !v)}
            className="flex h-12 items-center justify-center gap-2 rounded-2xl border border-ink/15 font-mono text-[13px] tracking-[0.22em] text-ink-soft transition-colors hover:bg-panel"
          >
            {showSolution ? <EyeOff size={15} /> : <Eye size={15} />}
            {showSolution ? 'SHOW MY PACK' : 'VIEW ONE SOLUTION'}
          </button>
        )}
        {toast && <p className="animate-rise text-center text-[13px] text-forest">{toast}</p>}
        {!p.practice && (
          <p className="text-center font-mono text-[12px] text-ink-soft">
            Next case in <Countdown />
          </p>
        )}

        {!p.practice && p.leaderboard.length > 0 && (
          <div className="rounded-2xl bg-panel p-4">
            <h3 className="label-caps mb-2 text-ink-faint">Fastest packers this case</h3>
            <ol className="flex flex-col gap-1">
              {p.leaderboard.slice(0, 5).map((e) => (
                <li
                  key={e.username}
                  className={`flex items-center justify-between rounded-lg px-2 py-1 text-[14px] ${
                    e.username === p.username ? 'bg-forest-soft font-medium text-forest' : 'text-ink-soft'
                  }`}
                >
                  <span className="flex items-center gap-2">
                    <span className="w-5 font-mono text-[12px] text-ink-faint">{e.rank}</span>u/{e.username}
                  </span>
                  <span className="font-mono text-[13px] tabular-nums">{formatTime(e.elapsedMs)}</span>
                </li>
              ))}
            </ol>
          </div>
        )}
      </section>
    </div>
  );
};
