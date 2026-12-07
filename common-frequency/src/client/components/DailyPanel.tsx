import { useState } from 'react';
import { navigateTo, showToast } from '@devvit/web/client';
import { DAILY_SIZE, shareText } from '../../shared/daily';
import type { DailyView, RoundView } from '../../shared/types';
import { trpc } from '../trpc';
import { cn } from '../utils';
import { RoundCard } from './RoundCard';
import { BAND_SWATCH, copyText } from '../share';
import { Button } from './ui';

type DailyPanelProps = {
  daily: DailyView | null;
  onRefresh: () => Promise<void>;
  onTransmit: () => void;
};

const isDone = (round: RoundView) =>
  round.isAuthor || (round.hasGuessed && round.pendingCall === null);

const pointsOf = (round: RoundView) =>
  round.isAuthor ? null : (round.reveal?.points ?? null);

export const DailyPanel = ({
  daily,
  onRefresh,
  onTransmit,
}: DailyPanelProps) => {
  const [currentId, setCurrentId] = useState<string | null>(null);
  const [sharing, setSharing] = useState(false);

  if (!daily) {
    return (
      <p className="text-cream-dim animate-pulse py-20 text-center font-bold">
        Fetching today’s five…
      </p>
    );
  }

  if (daily.rounds.length < DAILY_SIZE) {
    return (
      <div className="flex flex-col items-center gap-4 py-12 text-center">
        <p className="text-cream text-xl font-black">
          Daily Frequency #{daily.number} is still warming up
        </p>
        <p className="text-cream-dim">
          The daily picks the five most-played signals. It needs {DAILY_SIZE} on
          air, and there are {daily.rounds.length} so far.
        </p>
        <Button onClick={onTransmit}>Send a signal</Button>
      </div>
    );
  }

  const points = daily.rounds.map(pointsOf);
  const total = points.reduce<number>((sum, value) => sum + (value ?? 0), 0);
  const current =
    daily.rounds.find((round) => round.id === currentId) ??
    daily.rounds.find((round) => !isDone(round)) ??
    null;
  const text = shareText(daily.number, points, daily.streak);

  const share = async () => {
    setSharing(true);
    try {
      await copyText(text, 'Grid copied');
      const result = await trpc.daily.share.mutate({ text });
      showToast(
        result.posted
          ? 'Your grid is in the comments'
          : 'Copied — paste it in the comments'
      );
    } catch (error) {
      showToast(
        error instanceof Error ? error.message : 'Could not post your grid'
      );
    } finally {
      setSharing(false);
    }
  };

  return (
    <div className="flex flex-col gap-4">
      <header className="flex items-end justify-between">
        <div>
          <h2 className="text-cream text-2xl font-black">
            Daily Frequency #{daily.number}
          </h2>
          <p className="text-cream-dim text-sm">
            Yesterday’s five most-played signals. Same for everyone.
          </p>
        </div>
        <div className="text-right">
          <p className="text-band-two text-2xl font-black tabular-nums">
            {daily.streak}
          </p>
          <p className="text-cream-dim text-xs">day streak</p>
        </div>
      </header>
      <div className="flex gap-2">
        {daily.rounds.map((round, index) => (
          <button
            key={round.id}
            onClick={() => setCurrentId(round.id)}
            aria-label={`Signal ${index + 1}`}
            className={cn(
              'press flex h-12 flex-1 cursor-pointer items-center justify-center rounded-sm border-2 text-base font-black',
              isDone(round)
                ? cn(
                    BAND_SWATCH[pointsOf(round) ?? -1] ?? 'bg-cream-dim',
                    'text-cream border-transparent'
                  )
                : 'border-cream-dim/50 text-cream-dim',
              current?.id === round.id && 'ring-cream ring-2'
            )}
          >
            {isDone(round)
              ? round.isAuthor
                ? 'You'
                : pointsOf(round)
              : index + 1}
          </button>
        ))}
      </div>
      {current && !isDone(current) ? (
        <RoundCard key={current.id} round={current} onRefresh={onRefresh} />
      ) : current ? (
        <RoundCard
          key={current.id}
          round={current}
          onRefresh={onRefresh}
          footer={
            <Button tone="cream" onClick={() => setCurrentId(null)}>
              Back to today’s grid
            </Button>
          }
        />
      ) : (
        <section className="bg-cream flex flex-col items-center gap-3 rounded-sm p-5 text-center shadow-[0_5px_0_rgba(0,0,0,0.35)]">
          <p className="text-board-deep text-3xl font-black tabular-nums">
            {total}/{points.filter((value) => value !== null).length * 4}
          </p>
          <pre className="text-2xl leading-none">{text.split('\n')[1]}</pre>
          <p className="text-board/80 text-sm">
            {daily.streak > 1
              ? `${daily.streak} days in a row. Best: ${daily.bestStreak}.`
              : 'Come back tomorrow to start a streak.'}
          </p>
          <Button disabled={sharing} onClick={() => void share()}>
            Post my grid to the comments
          </Button>
          <Button
            tone="cream"
            onClick={() => void copyText(text, 'Grid copied')}
          >
            Copy grid
          </Button>
          {daily.postUrl && (
            <button
              onClick={() => daily.postUrl && navigateTo(daily.postUrl)}
              className="text-board-deep hover:text-flame min-h-11 cursor-pointer text-sm font-bold underline underline-offset-4"
            >
              See everyone’s grids
            </button>
          )}
        </section>
      )}
    </div>
  );
};
