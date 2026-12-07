import { useState } from 'react';
import type { ReactNode } from 'react';
import { showToast } from '@devvit/web/client';
import {
  BULLSEYE,
  guessPoints,
  pointsEmoji,
  scoreLabel,
} from '../../shared/scoring';
import type { Side } from '../../shared/scoring';
import type { RevealData, RoundView } from '../../shared/types';
import { trpc } from '../trpc';
import { Dial } from './Dial';
import { copyText } from '../share';
import { Button, Wheel } from './ui';

type RoundCardProps = {
  round: RoundView;
  onRefresh: () => Promise<void>;
  footer?: ReactNode;
};

const callLine = (reveal: RevealData) => {
  if (reveal.call === null || reveal.crowdBefore === null) return null;
  if (reveal.callPoints === 1) {
    return `You called ${reveal.call} of the crowd. Right side, +1.`;
  }
  if (guessPoints(reveal.target, reveal.crowdBefore) === BULLSEYE) {
    return 'The crowd was already in the bullseye, so no call point.';
  }
  return `You called ${reveal.call} of the crowd. Wrong side.`;
};

const roundShare = (round: RoundView, reveal: RevealData) => {
  const beat =
    reveal.beatPercent !== null
      ? `, beat ${reveal.beatPercent}% of listeners`
      : '';
  return `📻 "${round.clue}" (${round.conceptLeft} ↔ ${round.conceptRight})\n${pointsEmoji(reveal.points)} I scored ${reveal.points ?? 0}/4${beat}.\nCan you read this psychic? Common Frequency on Reddit`;
};

const Fact = ({ label, value }: { label: string; value: string }) => (
  <div className="flex flex-col items-center">
    <span className="text-cream text-lg leading-tight font-black tabular-nums">
      {value}
    </span>
    <span className="text-cream-dim text-xs">{label}</span>
  </div>
);

export const RoundCard = ({ round, onRefresh, footer }: RoundCardProps) => {
  const [guess, setGuess] = useState(90);
  const [crowd, setCrowd] = useState<number | null>(null);
  const [busy, setBusy] = useState(false);
  const [justRevealed, setJustRevealed] = useState(false);
  const reveal = round.reveal;
  const pendingCrowd = round.pendingCall ?? crowd;

  const run = async (task: () => Promise<void>) => {
    setBusy(true);
    try {
      await task();
    } catch (error) {
      showToast(
        error instanceof Error ? error.message : 'Signal lost — try again'
      );
    } finally {
      setBusy(false);
    }
  };

  const lockIn = () =>
    run(async () => {
      const result = await trpc.guess.submit.mutate({
        roundId: round.id,
        value: guess,
      });
      if (result.status === 'awaitingCall') {
        setCrowd(result.crowd);
      } else {
        setJustRevealed(true);
      }
      await onRefresh();
    });

  const makeCall = (side: Side) =>
    run(async () => {
      await trpc.guess.pickSide.mutate({ roundId: round.id, side });
      setJustRevealed(true);
      await onRefresh();
    });

  const header = (
    <>
      <div className="text-cream-dim flex items-center justify-between text-sm">
        <span>u/{round.author} is the psychic</span>
        <span className="tabular-nums">
          {round.guessCount} {round.guessCount === 1 ? 'listener' : 'listeners'}
        </span>
      </div>
      <p className="text-cream mt-3 text-center text-2xl leading-tight font-black">
        “{round.clue}”
      </p>
    </>
  );

  const wheel = (dial: ReactNode) => (
    <Wheel
      dial={dial}
      left={round.conceptLeft}
      right={round.conceptRight}
      paletteIndex={Number(round.id)}
    />
  );

  if (reveal) {
    const line = round.isAuthor ? null : callLine(reveal);
    return (
      <section className="bg-board/60 rounded-[22px] border-2 border-[#12152e] p-4">
        {header}
        <div className="mt-3 flex flex-col gap-4">
          {wheel(
            <Dial
              value={reveal.yourGuess}
              target={reveal.target}
              average={reveal.average}
              crowd={reveal.crowdBefore}
              histogram={reveal.histogram}
              shutter={justRevealed ? 'opening' : 'none'}
              disabled
            />
          )}
          {round.isAuthor ? (
            <p className="text-band-two text-center text-base font-black">
              Your signal: {reveal.onFrequency} of {reveal.guessCount} on
              frequency, {reveal.bullseyes}{' '}
              {reveal.bullseyes === 1 ? 'bullseye' : 'bullseyes'}
            </p>
          ) : (
            reveal.points !== null && (
              <div className="flex flex-col items-center gap-1 text-center">
                <p className="stamp text-band-two text-3xl font-black">
                  {scoreLabel(reveal.points)} +{reveal.points}
                </p>
                {reveal.beatPercent !== null && (
                  <p className="text-cream text-sm font-semibold">
                    You read this psychic better than {reveal.beatPercent}% of
                    listeners
                  </p>
                )}
                {line && <p className="text-cream-dim text-sm">{line}</p>}
              </div>
            )
          )}
          <div className="grid grid-cols-4 gap-1 rounded-xl bg-[#12152e]/50 py-2">
            <Fact label="target" value={`${reveal.target}°`} />
            <Fact
              label="crowd"
              value={reveal.average !== null ? `${reveal.average}°` : '–'}
            />
            <Fact label="on freq" value={String(reveal.onFrequency)} />
            <Fact label="bullseyes" value={String(reveal.bullseyes)} />
          </div>
          <p className="text-cream-dim text-center text-xs">
            Red needle is you, green is the crowd you called against, dashed is
            everyone. The ring shows where people landed.
          </p>
          {!round.isAuthor && reveal.points !== null && (
            <Button
              tone="cream"
              onClick={() => {
                void copyText(
                  roundShare(round, reveal),
                  'Result copied — no spoilers, paste it anywhere'
                );
              }}
            >
              Copy my result
            </Button>
          )}
          {footer}
        </div>
      </section>
    );
  }

  if (pendingCrowd !== null) {
    return (
      <section className="bg-board/60 rounded-[22px] border-2 border-[#12152e] p-4">
        {header}
        <div className="mt-3 flex flex-col gap-4">
          {wheel(
            <Dial value={null} crowd={pendingCrowd} shutter="closed" disabled />
          )}
          <p className="text-cream text-center text-base font-bold">
            The crowd’s dial is set. Is the target to its left or its right?
          </p>
          <p className="text-cream-dim -mt-2 text-center text-sm">
            Call it right for +1. A crowd bullseye cancels the call.
          </p>
          <div className="grid grid-cols-2 gap-3">
            <Button
              tone="teal"
              disabled={busy}
              onClick={() => void makeCall('left')}
            >
              Left
            </Button>
            <Button
              tone="teal"
              disabled={busy}
              onClick={() => void makeCall('right')}
            >
              Right
            </Button>
          </div>
        </div>
      </section>
    );
  }

  return (
    <section className="bg-board/60 rounded-[22px] border-2 border-[#12152e] p-4">
      {header}
      <div className="mt-3 flex flex-col gap-4">
        {wheel(<Dial value={guess} onChange={setGuess} shutter="closed" />)}
        <p className="text-cream-dim text-center text-sm">
          Drag the needle to where you think the psychic was pointing.
        </p>
        <Button disabled={busy} onClick={() => void lockIn()}>
          {busy ? 'Locking in…' : 'Lock in'}
        </Button>
      </div>
    </section>
  );
};
