import { formatTime } from '../../shared/date';
import { RankBadge } from './RankBadge';
import type { LeaderRow } from '../../shared/api';

const Row = ({ row, me }: { row: LeaderRow; me: boolean }) => (
  <li
    className={`tabular flex items-center gap-2 rounded-lg px-2.5 py-1.5 font-mono text-[13px] ${
      me ? 'bg-go/20 text-white ring-1 ring-go/60' : 'text-slate-200 odd:bg-white/[0.04]'
    }`}
  >
    <span className="flex w-9 shrink-0">
      <RankBadge rank={row.rank} />
    </span>
    <span className="min-w-0 flex-1 truncate font-bold">{me ? 'YOU' : row.username}</span>
    <span className="hidden w-14 text-right text-[11px] text-slate-400 sm:inline">{Math.round(row.topSpeedMph)} mph</span>
    <span className="w-[4.6rem] text-right font-black">{formatTime(row.timeMs)}</span>
  </li>
);

/** Top 10 plus the rival ahead, you, and the rival behind (if you're outside the top 10). */
export const Leaderboard = ({
  top,
  rivals,
  total,
  userId,
}: {
  top: LeaderRow[];
  rivals: LeaderRow[];
  total: number;
  userId: string | null;
}) => {
  const topIds = new Set(top.map((r) => r.userId));
  const extra = rivals.filter((r) => !topIds.has(r.userId));
  if (top.length === 0) {
    return (
      <div className="rounded-xl bg-white/[0.04] px-4 py-6 text-center font-mono text-sm text-slate-400">
        No times yet today. The top spot is yours to take.
      </div>
    );
  }
  return (
    <div>
      <ol className="flex flex-col gap-0.5">
        {top.map((r) => (
          <Row key={r.userId} row={r} me={r.userId === userId} />
        ))}
      </ol>
      {extra.length > 0 && (
        <>
          <div className="my-1.5 text-center font-mono text-xs text-slate-500">• • •</div>
          <ol className="flex flex-col gap-0.5">
            {extra.map((r) => (
              <Row key={r.userId} row={r} me={r.userId === userId} />
            ))}
          </ol>
        </>
      )}
      <div className="mt-2 text-center font-mono text-[11px] text-slate-500">{total.toLocaleString('en-US')} drifters today</div>
    </div>
  );
};
