import { useReducer, useState } from 'react';
import type { ReactNode } from 'react';
import { cardAt, drawCardId } from '../../shared/deck';
import {
  initialParty,
  otherTeam,
  partyReducer,
  WINNING_SCORE,
} from '../../shared/party';
import type { PartyState } from '../../shared/party';
import { scoreLabel, spinTarget } from '../../shared/scoring';
import { cn } from '../utils';
import { Dial } from './Dial';
import { Button, Wheel } from './ui';

const inputClass =
  'min-h-11 rounded-md border-2 border-board-deep/25 bg-white/80 px-3 py-2 text-base font-semibold text-board-deep placeholder:text-board-deep/40 focus:border-flame focus:outline-none';

const Scoreboard = ({ state }: { state: PartyState }) => (
  <div className="grid grid-cols-2 gap-2">
    {state.teams.map((team, index) => {
      const active = state.phase !== 'setup' && state.active === index;
      return (
        <div
          key={team.name + String(index)}
          className={cn(
            'flex items-center justify-between rounded-sm px-3 py-2',
            index === 0 ? 'bg-plum' : 'bg-teal-hand',
            active && 'ring-cream ring-4'
          )}
        >
          <span className="text-board-deep truncate text-sm font-black">
            {team.name}
          </span>
          <span className="text-board-deep text-2xl font-black tabular-nums">
            {team.score}
          </span>
        </div>
      );
    })}
  </div>
);

const Prompt = ({ title, body }: { title: string; body?: string }) => (
  <div className="text-center">
    <p className="text-cream text-xl font-black">{title}</p>
    {body && <p className="text-cream-dim mt-1 text-sm">{body}</p>}
  </div>
);

export const PartyPanel = () => {
  const [state, dispatch] = useReducer(partyReducer, undefined, initialParty);
  const [names, setNames] = useState<[string, string]>(['', '']);
  const [clue, setClue] = useState('');

  const team = state.teams[state.active];
  const rival = state.teams[otherTeam(state.active)];
  const turn = state.turn;
  const card = turn ? cardAt(turn.cardId) : null;
  const spectrum = card && turn ? card.sides[turn.side] : null;

  const wheel = (dial: ReactNode) =>
    spectrum && turn ? (
      <Wheel
        dial={dial}
        left={spectrum.left}
        right={spectrum.right}
        paletteIndex={turn.cardId}
      />
    ) : null;

  if (state.phase === 'setup') {
    return (
      <section className="bg-cream flex flex-col gap-4 rounded-sm p-4 shadow-[0_5px_0_rgba(0,0,0,0.35)]">
        <div>
          <h2 className="text-board-deep text-xl font-black">
            Party mode: one phone, two teams
          </h2>
          <p className="text-board/80 mt-2 text-sm">
            The full board game, pass-and-play. Each turn one player is the
            psychic: they see the hidden target, pick a side of the card and say
            one clue. Their team turns the dial. Then the other team calls
            whether the target is left or right of it.
          </p>
          <ul className="text-board/80 mt-2 list-disc pl-5 text-sm">
            <li>Bands score 4, 3 and 2 points. A correct call scores 1.</li>
            <li>A bullseye means the call scores nothing.</li>
            <li>The second team starts on 1 point.</li>
            <li>Hit a bullseye while behind and your team goes again.</li>
            <li>First to {WINNING_SCORE} with the lead wins.</li>
          </ul>
        </div>
        <div className="grid grid-cols-2 gap-2">
          <input
            className={inputClass}
            value={names[0]}
            onChange={(e) => setNames([e.target.value, names[1]])}
            placeholder="Team Left"
            maxLength={20}
          />
          <input
            className={inputClass}
            value={names[1]}
            onChange={(e) => setNames([names[0], e.target.value])}
            placeholder="Team Right"
            maxLength={20}
          />
        </div>
        <Button onClick={() => dispatch({ type: 'start', names })}>
          Start the game
        </Button>
      </section>
    );
  }

  return (
    <div className="flex flex-col gap-4">
      <Scoreboard state={state} />
      <section className="bg-board/60 flex flex-col gap-4 rounded-[22px] border-2 border-[#12152e] p-4">
        {state.phase === 'handoff' && (
          <>
            <Prompt
              title={`Pass the phone to ${team.name}’s psychic`}
              body="Everyone else, look away from the screen."
            />
            <Dial value={null} shutter="closed" disabled />
            <Button
              onClick={() => {
                setClue('');
                dispatch({
                  type: 'draw',
                  cardId: drawCardId(Math.random(), state.usedCards),
                  target: spinTarget(Math.random()),
                });
              }}
            >
              I’m the psychic, show me
            </Button>
          </>
        )}

        {state.phase === 'psychic' && turn && (
          <>
            <Prompt
              title="Only you can see this"
              body="Pick a side of the card, then say your clue out loud."
            />
            {wheel(<Dial value={null} target={turn.target} disabled />)}
            <Button tone="cream" onClick={() => dispatch({ type: 'flip' })}>
              Flip the card
            </Button>
            <input
              className={inputClass}
              value={clue}
              onChange={(e) => setClue(e.target.value)}
              placeholder="Type the clue too (optional)"
              maxLength={80}
            />
            <Button onClick={() => dispatch({ type: 'clue', clue })}>
              Hide the target and hand over
            </Button>
          </>
        )}

        {state.phase === 'guess' && turn && (
          <>
            <Prompt
              title={`${team.name}, turn the dial`}
              body={
                turn.clue
                  ? `The clue: “${turn.clue}”`
                  : 'Talk it out, then lock in.'
              }
            />
            {wheel(
              <Dial
                value={turn.dial}
                onChange={(value) => dispatch({ type: 'dial', value })}
                shutter="closed"
              />
            )}
            <Button onClick={() => dispatch({ type: 'lock' })}>Lock in</Button>
          </>
        )}

        {state.phase === 'call' && turn && (
          <>
            <Prompt
              title={`${rival.name}: left or right?`}
              body="Is the target to the left or right of their needle?"
            />
            {wheel(<Dial value={turn.dial} shutter="closed" disabled />)}
            <div className="grid grid-cols-2 gap-3">
              <Button
                tone="teal"
                onClick={() => dispatch({ type: 'call', side: 'left' })}
              >
                Left
              </Button>
              <Button
                tone="teal"
                onClick={() => dispatch({ type: 'call', side: 'right' })}
              >
                Right
              </Button>
            </div>
          </>
        )}

        {state.phase === 'reveal' && turn && (
          <>
            {wheel(
              <Dial
                value={turn.dial}
                target={turn.target}
                shutter="opening"
                disabled
              />
            )}
            <div className="text-center">
              <p className="stamp text-band-two text-3xl font-black">
                {scoreLabel(turn.points)} +{turn.points}
              </p>
              <p className="text-cream mt-1">
                {rival.name} called {turn.call}:{' '}
                {turn.callPoint > 0
                  ? 'correct, +1.'
                  : turn.points === 4
                    ? 'blocked by the bullseye.'
                    : 'wrong.'}
              </p>
              {turn.catchUp && (
                <p className="text-teal-hand mt-1 font-bold">
                  Bullseye while behind. {team.name} goes again!
                </p>
              )}
            </div>
            <Button onClick={() => dispatch({ type: 'next' })}>
              Next turn
            </Button>
          </>
        )}

        {state.phase === 'over' && state.winner !== null && (
          <>
            <Prompt
              title={`${state.teams[state.winner].name} win!`}
              body={`${state.teams[0].score} to ${state.teams[1].score} after ${state.turnNumber} turns.`}
            />
            <Button onClick={() => dispatch({ type: 'start', names })}>
              Rematch
            </Button>
            <Button tone="ghost" onClick={() => dispatch({ type: 'reset' })}>
              New teams
            </Button>
          </>
        )}
      </section>
    </div>
  );
};
