import { useEffect, useState } from 'react';
import { navigateTo, showToast } from '@devvit/web/client';
import type { DraftView } from '../../shared/types';
import { trpc } from '../trpc';
import { cn } from '../utils';
import { Dial } from './Dial';
import { Button, Wheel } from './ui';

type SubmitPanelProps = {
  onSubmitted: () => Promise<void>;
};

const inputClass =
  'min-h-11 rounded-md border-2 border-board-deep/25 bg-white/80 px-3 py-2 text-base font-semibold text-board-deep placeholder:text-board-deep/40 focus:border-flame focus:outline-none';

export const SubmitPanel = ({ onSubmitted }: SubmitPanelProps) => {
  const [draft, setDraft] = useState<DraftView | null>(null);
  const [side, setSide] = useState<0 | 1>(0);
  const [custom, setCustom] = useState(false);
  const [customLeft, setCustomLeft] = useState('');
  const [customRight, setCustomRight] = useState('');
  const [clue, setClue] = useState('');
  const [busy, setBusy] = useState(false);
  const [postUrl, setPostUrl] = useState<string | null>(null);
  const [sent, setSent] = useState(false);
  const [drawCount, setDrawCount] = useState(0);

  useEffect(() => {
    let active = true;
    const load = () => {
      trpc.round.draft
        .query()
        .then((next) => {
          if (active) setDraft(next);
        })
        .catch((error: unknown) => {
          showToast(
            error instanceof Error ? error.message : 'Could not draw a card'
          );
        });
    };
    const id = setTimeout(load, 0);
    return () => {
      active = false;
      clearTimeout(id);
    };
  }, [drawCount]);

  const spectrum = draft
    ? custom
      ? {
          left: customLeft.trim() || 'Left',
          right: customRight.trim() || 'Right',
        }
      : draft.sides[side]
    : null;

  const ready =
    draft !== null &&
    clue.trim().length > 0 &&
    (!custom ||
      (customLeft.trim().length > 0 && customRight.trim().length > 0));

  const redraw = async () => {
    setBusy(true);
    try {
      setDraft(await trpc.round.redraw.mutate());
      setSide(0);
    } catch (error) {
      showToast(
        error instanceof Error ? error.message : 'Could not draw a card'
      );
    } finally {
      setBusy(false);
    }
  };

  const transmit = async () => {
    setBusy(true);
    try {
      const response = await trpc.round.submit.mutate({
        side,
        clue: clue.trim(),
        custom: custom
          ? { conceptLeft: customLeft.trim(), conceptRight: customRight.trim() }
          : undefined,
      });
      setPostUrl(response.postUrl);
      setSent(true);
      setClue('');
      setCustomLeft('');
      setCustomRight('');
      setCustom(false);
      setSide(0);
      setDraft(null);
      await onSubmitted();
    } catch (error) {
      showToast(
        error instanceof Error ? error.message : 'Could not send your signal'
      );
    } finally {
      setBusy(false);
    }
  };

  if (sent) {
    return (
      <section className="bg-cream flex flex-col items-center gap-4 rounded-sm p-6 text-center shadow-[0_5px_0_rgba(0,0,0,0.35)]">
        <p className="text-board-deep text-xl font-black">
          Your signal is on air.
        </p>
        <p className="text-board/80">
          It has its own post now. Every listener who lands on frequency earns
          you a point on the psychics board.
        </p>
        {postUrl && (
          <Button onClick={() => navigateTo(postUrl)}>Open its post</Button>
        )}
        <Button
          tone="ghost"
          className="text-board-deep hover:text-flame"
          onClick={() => {
            setSent(false);
            setDrawCount((count) => count + 1);
          }}
        >
          Draw another card
        </Button>
      </section>
    );
  }

  return (
    <section className="bg-cream flex flex-col gap-4 rounded-sm p-4 shadow-[0_5px_0_rgba(0,0,0,0.35)]">
      <div>
        <h2 className="text-board-deep text-xl font-black">
          You’re the psychic
        </h2>
        <p className="text-board/75 mt-1 text-sm">
          The wheel was spun for you. Only you can see where the target landed.
          Pick a side of the card and give one clue that points there.
        </p>
      </div>
      {!draft || !spectrum ? (
        <p className="text-board/60 animate-pulse py-10 text-center font-bold">
          Spinning the wheel…
        </p>
      ) : (
        <>
          <div className="rounded-[18px] bg-[#252a52] p-3">
            <Wheel
              dial={<Dial value={null} target={draft.target} disabled />}
              left={spectrum.left}
              right={spectrum.right}
              paletteIndex={draft.cardId}
            />
          </div>
          {!custom && (
            <div className="grid grid-cols-2 gap-2">
              {draft.sides.map((option, index) => (
                <button
                  key={`${option.left}-${option.right}`}
                  onClick={() => setSide(index === 0 ? 0 : 1)}
                  className={cn(
                    'press min-h-11 cursor-pointer rounded-sm border-2 px-2 py-2 text-sm font-bold',
                    side === index
                      ? 'border-flame bg-flame/10 text-board-deep'
                      : 'border-board-deep/20 text-board/70'
                  )}
                >
                  {option.left} to {option.right}
                </button>
              ))}
            </div>
          )}
          {custom && (
            <div className="grid grid-cols-2 gap-2">
              <input
                className={inputClass}
                value={customLeft}
                onChange={(e) => setCustomLeft(e.target.value)}
                placeholder="Left end"
                maxLength={40}
              />
              <input
                className={inputClass}
                value={customRight}
                onChange={(e) => setCustomRight(e.target.value)}
                placeholder="Right end"
                maxLength={40}
              />
            </div>
          )}
          <div className="flex justify-between gap-2">
            <button
              onClick={() => void redraw()}
              disabled={busy || custom}
              className="text-board-deep hover:text-flame min-h-11 cursor-pointer text-sm font-bold underline underline-offset-4 disabled:opacity-40"
            >
              Draw a different card
            </button>
            <button
              onClick={() => setCustom((value) => !value)}
              className="text-board-deep hover:text-flame min-h-11 cursor-pointer text-sm font-bold underline underline-offset-4"
            >
              {custom ? 'Use the card' : 'Write my own spectrum'}
            </button>
          </div>
          <input
            className={inputClass}
            value={clue}
            onChange={(e) => setClue(e.target.value)}
            placeholder="Your clue, e.g. “a lukewarm bath”"
            maxLength={80}
          />
          <Button disabled={!ready || busy} onClick={() => void transmit()}>
            {busy ? 'Sending…' : 'Send signal'}
          </Button>
        </>
      )}
    </section>
  );
};
