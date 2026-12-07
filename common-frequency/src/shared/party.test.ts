import { describe, expect, it } from 'vitest';
import { cardAt, DECK, drawCardId } from './deck';
import { advanceStreak, dailyNumber, dayKey, shareText } from './daily';
import { decideWinner, initialParty, partyReducer } from './party';
import type { PartyAction, PartyState } from './party';

const run = (state: PartyState, actions: PartyAction[]) =>
  actions.reduce(partyReducer, state);

const turn = (target: number, dial: number, side: 'left' | 'right') =>
  [
    { type: 'draw', cardId: 1, target },
    { type: 'clue', clue: 'clue' },
    { type: 'dial', value: dial },
    { type: 'lock' },
    { type: 'call', side },
  ] satisfies PartyAction[];

describe('party mode rules', () => {
  it('starts the second team with one point, like the box rules', () => {
    const state = partyReducer(initialParty(), {
      type: 'start',
      names: ['Owls', 'Foxes'],
    });
    expect(state.teams).toEqual([
      { name: 'Owls', score: 0 },
      { name: 'Foxes', score: 1 },
    ]);
    expect(state.phase).toBe('handoff');
  });

  it('scores the dial for the active team and the call for the other', () => {
    const started = partyReducer(initialParty(), {
      type: 'start',
      names: ['A', 'B'],
    });
    const scored = run(started, turn(100, 112, 'left'));
    expect(scored.phase).toBe('reveal');
    expect(scored.turn?.points).toBe(2);
    expect(scored.turn?.callPoint).toBe(1);
    expect(scored.teams[0].score).toBe(2);
    expect(scored.teams[1].score).toBe(2);
    const next = partyReducer(scored, { type: 'next' });
    expect(next.active).toBe(1);
    expect(next.phase).toBe('handoff');
  });

  it('denies the call point on a bullseye', () => {
    const started = partyReducer(initialParty(), {
      type: 'start',
      names: ['A', 'B'],
    });
    const scored = run(started, turn(90, 91, 'left'));
    expect(scored.turn?.points).toBe(4);
    expect(scored.turn?.callPoint).toBe(0);
  });

  it('gives a trailing team another turn after a bullseye', () => {
    const behind: PartyState = {
      ...initialParty(),
      phase: 'handoff',
      teams: [
        { name: 'A', score: 0 },
        { name: 'B', score: 6 },
      ],
    };
    const scored = run(behind, turn(90, 90, 'right'));
    expect(scored.turn?.catchUp).toBe(true);
    expect(partyReducer(scored, { type: 'next' }).active).toBe(0);
  });

  it('ends the game when a team reaches ten with the lead', () => {
    const close: PartyState = {
      ...initialParty(),
      phase: 'handoff',
      teams: [
        { name: 'A', score: 8 },
        { name: 'B', score: 5 },
      ],
    };
    const scored = run(close, turn(90, 95, 'left'));
    const over = partyReducer(scored, { type: 'next' });
    expect(over.phase).toBe('over');
    expect(over.winner).toBe(0);
  });

  it('keeps playing when both teams tie at ten or more', () => {
    expect(
      decideWinner([
        { name: 'A', score: 10 },
        { name: 'B', score: 10 },
      ])
    ).toBeNull();
    expect(
      decideWinner([
        { name: 'A', score: 9 },
        { name: 'B', score: 11 },
      ])
    ).toBe(1);
  });

  it('lets the psychic flip the card before giving a clue', () => {
    const started = run(initialParty(), [
      { type: 'start', names: ['A', 'B'] },
      { type: 'draw', cardId: 3, target: 40 },
      { type: 'flip' },
    ]);
    expect(started.turn?.side).toBe(1);
    expect(started.usedCards).toEqual([3]);
  });
});

describe('deck', () => {
  it('has a healthy number of double-sided cards', () => {
    expect(DECK.length).toBeGreaterThanOrEqual(70);
    expect(cardAt(DECK.length).id).toBe(0);
  });

  it('avoids cards already used this game', () => {
    const used = DECK.slice(1).map((card) => card.id);
    expect(drawCardId(0.7, used)).toBe(0);
  });
});

describe('daily helpers', () => {
  it('numbers days from launch', () => {
    expect(dailyNumber(Date.UTC(2026, 6, 15, 12))).toBe(1);
    expect(dailyNumber(Date.UTC(2026, 6, 16, 1))).toBe(2);
    expect(dayKey(Date.UTC(2026, 10, 27, 23))).toBe('2026-11-27');
  });

  it('extends streaks on consecutive days and resets after a gap', () => {
    const first = advanceStreak(null, '2026-11-25');
    const second = advanceStreak(first, '2026-11-26');
    expect(second).toEqual({ last: '2026-11-26', count: 2, best: 2 });
    expect(advanceStreak(second, '2026-11-26')).toBe(second);
    expect(advanceStreak(second, '2026-11-29')).toEqual({
      last: '2026-11-29',
      count: 1,
      best: 2,
    });
  });

  it('builds a spoiler-free share grid', () => {
    expect(shareText(12, [4, 3, 0, 2, null], 3)).toBe(
      '📻 Common Frequency Daily #12\n🟦🟥⬛🟨⬜ 9/16\n🔥 3-day streak'
    );
  });
});
