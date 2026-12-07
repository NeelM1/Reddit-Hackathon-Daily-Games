import { useState } from 'react';
import type { RoundView } from '../../shared/types';
import { RoundCard } from './RoundCard';
import { Button } from './ui';

type PlayPanelProps = {
  postRound: RoundView | null;
  feed: RoundView[];
  onRefresh: () => Promise<void>;
  onTransmit: () => void;
};

const isPlayable = (round: RoundView) =>
  !round.isAuthor && (!round.hasGuessed || round.pendingCall !== null);

const FeedList = ({
  feed,
  excludeId,
  onSelect,
}: {
  feed: RoundView[];
  excludeId: string | null;
  onSelect: (id: string) => void;
}) => {
  const items = feed.filter((item) => item.id !== excludeId);
  if (items.length === 0) return null;
  return (
    <section className="flex w-full flex-col gap-2">
      <h2 className="text-cream text-base font-black">More signals on air</h2>
      {items.map((item) => (
        <button
          key={item.id}
          onClick={() => onSelect(item.id)}
          className="press bg-cream flex min-h-11 cursor-pointer items-center gap-3 rounded-sm p-3 text-left shadow-[0_3px_0_rgba(0,0,0,0.3)]"
        >
          <div className="min-w-0 flex-1">
            <p className="text-board-deep truncate text-base font-black">
              “{item.clue}”
            </p>
            <p className="text-board/70 truncate text-sm">
              {item.conceptLeft} to {item.conceptRight}, by u/{item.author}
            </p>
          </div>
          <span
            className={
              isPlayable(item)
                ? 'bg-flame text-cream shrink-0 rounded-full px-3 py-1 text-sm font-black'
                : 'text-board/50 shrink-0 text-sm font-bold'
            }
          >
            {isPlayable(item) ? 'Play' : item.isAuthor ? 'Yours' : 'Played'}
          </span>
        </button>
      ))}
    </section>
  );
};

export const PlayPanel = ({
  postRound,
  feed,
  onRefresh,
  onTransmit,
}: PlayPanelProps) => {
  const [currentId, setCurrentId] = useState<string | null>(null);

  const rounds = postRound
    ? [postRound, ...feed.filter((round) => round.id !== postRound.id)]
    : feed;

  const current =
    rounds.find((round) => round.id === currentId) ??
    postRound ??
    rounds.find(isPlayable) ??
    rounds[0] ??
    null;

  if (!current) {
    return (
      <div className="flex flex-col items-center gap-5 py-12 text-center">
        <p className="text-cream text-xl font-black">The airwaves are quiet.</p>
        <p className="text-cream-dim">
          Nobody has sent a signal yet. Draw a card and be the first psychic.
        </p>
        <Button onClick={onTransmit}>Be the psychic</Button>
      </div>
    );
  }

  const currentIndex = rounds.findIndex((round) => round.id === current.id);
  const next =
    rounds.slice(currentIndex + 1).find(isPlayable) ??
    rounds.slice(0, currentIndex).find(isPlayable) ??
    null;

  return (
    <div className="flex flex-col gap-6">
      <RoundCard
        key={current.id}
        round={current}
        onRefresh={async () => {
          setCurrentId(current.id);
          await onRefresh();
        }}
        footer={
          next ? (
            <Button onClick={() => setCurrentId(next.id)}>Next signal</Button>
          ) : (
            <div className="bg-band-two flex flex-col items-center gap-2 rounded-md p-4 text-center">
              <p className="text-board-deep font-black">
                You’ve heard every signal on air.
              </p>
              <Button onClick={onTransmit}>Send the next one</Button>
            </div>
          )
        }
      />
      <FeedList
        feed={rounds}
        excludeId={current.id}
        onSelect={(id) => setCurrentId(id)}
      />
    </div>
  );
};
