import { useState } from 'react';
import type { LeaderboardEntry, LeaderboardView } from '../../shared/types';
import { cn } from '../utils';

type Board = 'listeners' | 'psychics';

const BOARDS: Board[] = ['listeners', 'psychics'];

type LeaderboardPanelProps = {
  data: LeaderboardView | null;
  username: string | undefined;
};

const badgeClass = (rank: number) =>
  rank === 1
    ? 'bg-flame text-cream'
    : rank === 2
      ? 'bg-band-two text-board-deep'
      : rank === 3
        ? 'bg-teal-hand text-board-deep'
        : 'bg-board-deep/10 text-board-deep';

const Row = ({
  entry,
  highlight,
  unit,
}: {
  entry: LeaderboardEntry;
  highlight: boolean;
  unit: string;
}) => (
  <li
    className={cn(
      'flex min-h-11 items-center gap-3 rounded-sm px-3 py-2',
      highlight && 'bg-flame/15 ring-flame ring-2'
    )}
  >
    <span
      className={cn(
        'flex h-8 w-8 shrink-0 items-center justify-center rounded-full text-sm font-black tabular-nums',
        badgeClass(entry.rank)
      )}
    >
      {entry.rank}
    </span>
    <span className="text-board-deep min-w-0 flex-1 truncate text-base font-bold">
      u/{entry.username}
    </span>
    <span className="text-board-deep shrink-0 text-base font-black tabular-nums">
      {entry.points} {unit}
    </span>
  </li>
);

export const LeaderboardPanel = ({ data, username }: LeaderboardPanelProps) => {
  const [board, setBoard] = useState<Board>('listeners');
  if (!data) {
    return (
      <p className="text-cream-dim py-16 text-center font-bold">
        Scanning the charts…
      </p>
    );
  }
  const rows = board === 'listeners' ? data.top : data.psychics;
  const meInTop =
    board === 'listeners' &&
    data.me !== null &&
    data.top.some((entry) => entry.username === data.me?.username);
  return (
    <section className="bg-cream rounded-sm p-4 shadow-[0_5px_0_rgba(0,0,0,0.35)]">
      <div className="bg-board-deep/10 grid grid-cols-2 gap-1 rounded-md p-1">
        {BOARDS.map((option) => (
          <button
            key={option}
            onClick={() => setBoard(option)}
            className={cn(
              'min-h-11 cursor-pointer rounded-sm text-base font-black',
              board === option ? 'bg-board text-cream' : 'text-board-deep'
            )}
          >
            {option === 'listeners' ? 'Best listeners' : 'Best psychics'}
          </button>
        ))}
      </div>
      <p className="text-board/75 mt-3 text-sm">
        {board === 'listeners'
          ? 'Dial points plus correct left/right calls, across every signal.'
          : 'One point each time a listener lands on your frequency.'}
      </p>
      {rows.length === 0 ? (
        <p className="text-board/60 py-10 text-center font-bold">
          Nobody has scored yet. The top spot is open.
        </p>
      ) : (
        <ol className="mt-3 flex flex-col gap-1">
          {rows.map((entry) => (
            <Row
              key={entry.username}
              entry={entry}
              highlight={entry.username === username}
              unit={board === 'listeners' ? 'pts' : 'hits'}
            />
          ))}
          {data.me && board === 'listeners' && !meInTop && (
            <>
              <li className="text-board/40 py-1 text-center text-sm font-bold">
                …
              </li>
              <Row entry={data.me} highlight unit="pts" />
            </>
          )}
        </ol>
      )}
    </section>
  );
};
