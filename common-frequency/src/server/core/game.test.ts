import { expect } from 'vitest';
import { test } from '../test';
import { DECK } from '../../shared/deck';
import {
  ensureDaily,
  isDailyComplete,
  recordDailyProgress,
  streakFor,
} from './daily';
import { draftConsume, draftNewCard, draftOpen } from './drafts';
import { guessCall, guessSubmit } from './guesses';
import { leaderboardMe, leaderboardTop, psychicTop } from './leaderboard';
import { roundPostTitle } from './post';
import { seedStarters, STARTER_AUTHOR } from './seed';
import {
  latestRoundIds,
  linkRoundToPost,
  roundGet,
  submitRound,
} from './rounds';
import { feedView, postInfo, postRoundView, roundView } from './views';

const prompt = (clue: string, target: number) => ({
  conceptLeft: 'Hot',
  conceptRight: 'Cold',
  clue,
  target,
});

const revealOf = async (username: string, roundId: string, value: number) => {
  const outcome = await guessSubmit(username, roundId, value);
  if (outcome.status !== 'ok' && outcome.status !== 'alreadyGuessed') {
    throw new Error(outcome.status);
  }
  if (outcome.result.status === 'revealed') return outcome.result.reveal;
  const called = await guessCall(username, roundId, 'left');
  if (called.status !== 'ok') throw new Error(called.status);
  return called.reveal;
};

test('a submission is live immediately and appears in the feed', async () => {
  const submitted = await submitRound(prompt('Coffee', 45), 'psychic');
  const feed = await feedView('psychic', 5);
  expect(feed[0]?.id).toBe(submitted.id);
  expect(feed[0]?.isAuthor).toBe(true);
  expect(feed[0]?.reveal?.target).toBe(45);
});

test('anyone can keep posting — every signal stays in the feed', async () => {
  await submitRound(prompt('one', 10), 'one');
  await submitRound(prompt('two', 20), 'two');
  await submitRound(prompt('three', 30), 'one');
  const feed = await feedView(undefined, 10);
  expect(feed.map((round) => round.clue)).toEqual(['three', 'two', 'one']);
  expect(await latestRoundIds(10)).toHaveLength(3);
});

test('the first listener sees the reveal straight away', async () => {
  const submitted = await submitRound(prompt('secret', 120), 'psychic');
  const before = await roundView(submitted.id, 'listener');
  expect(before?.reveal).toBeNull();
  const outcome = await guessSubmit('listener', submitted.id, 118);
  expect(outcome.status).toBe('ok');
  if (outcome.status === 'ok' && outcome.result.status === 'revealed') {
    expect(outcome.result.reveal.target).toBe(120);
    expect(outcome.result.reveal.points).toBe(4);
  } else {
    throw new Error('expected an immediate reveal');
  }
});

test('later listeners call left or right of the crowd before the reveal', async () => {
  const submitted = await submitRound(prompt('clue', 60), 'psychic');
  await revealOf('first', submitted.id, 100);
  const outcome = await guessSubmit('second', submitted.id, 62);
  expect(outcome.status).toBe('ok');
  if (outcome.status !== 'ok' || outcome.result.status !== 'awaitingCall') {
    throw new Error('expected a call step');
  }
  expect(outcome.result.crowd).toBe(100);
  const hidden = await roundView(submitted.id, 'second');
  expect(hidden?.pendingCall).toBe(100);
  expect(hidden?.reveal).toBeNull();
  const called = await guessCall('second', submitted.id, 'left');
  expect(called.status).toBe('ok');
  if (called.status === 'ok') {
    expect(called.reveal.callPoints).toBe(1);
    expect(called.reveal.crowdBefore).toBe(100);
    expect(called.reveal.beatPercent).toBe(100);
    expect(called.reveal.histogram[12]).toBe(1);
    expect(called.reveal.histogram[20]).toBe(1);
  }
  const me = await leaderboardMe('second');
  expect(me?.points).toBe(5);
  const again = await guessCall('second', submitted.id, 'right');
  expect(again.status === 'ok' && again.reveal.call).toBe('left');
  expect((await leaderboardMe('second'))?.points).toBe(5);
});

test('guessing scores the guesser and rewards the psychic', async () => {
  const submitted = await submitRound(prompt('clue', 90), 'psychic');
  const sharp = await revealOf('sharp', submitted.id, 90);
  expect(sharp.points).toBe(4);
  const fuzzy = await revealOf('fuzzy', submitted.id, 140);
  expect(fuzzy.points).toBe(0);
  expect(fuzzy.average).toBe(115);
  expect(fuzzy.onFrequency).toBe(1);
  expect(fuzzy.bullseyes).toBe(1);
  const top = await leaderboardTop(10);
  expect(top[0]).toEqual({ username: 'sharp', points: 4, rank: 1 });
  expect(await psychicTop(5)).toEqual([
    { username: 'psychic', points: 1, rank: 1 },
  ]);
});

test('authors cannot guess on their own round', async () => {
  const submitted = await submitRound(prompt('mine', 30), 'psychic');
  const outcome = await guessSubmit('psychic', submitted.id, 30);
  expect(outcome.status).toBe('authorCannotGuess');
});

test('duplicate guesses keep the original', async () => {
  const submitted = await submitRound(prompt('clue', 90), 'psychic');
  await revealOf('listener', submitted.id, 88);
  const duplicate = await guessSubmit('listener', submitted.id, 10);
  expect(duplicate.status).toBe('alreadyGuessed');
  if (
    duplicate.status === 'alreadyGuessed' &&
    duplicate.result.status === 'revealed'
  ) {
    expect(duplicate.result.reveal.yourGuess).toBe(88);
    expect(duplicate.result.reveal.guessCount).toBe(1);
  }
});

test('guessing on a missing round reports no round', async () => {
  expect((await guessSubmit('listener', 'missing', 90)).status).toBe(
    'noSuchRound'
  );
});

test('round posts are titled left --> right : clue', () => {
  expect(roundPostTitle(prompt('Coffee', 45))).toBe('Hot --> Cold : Coffee');
});

test('a post bound to a round returns its view and info', async () => {
  const submitted = await submitRound(prompt('first', 10), 'one');
  await linkRoundToPost(submitted.id, 't3_first');
  const view = await postRoundView('t3_first', 'listener');
  expect(view?.clue).toBe('first');
  await revealOf('listener', submitted.id, 12);
  const after = await postRoundView('t3_first', 'listener');
  expect(after?.reveal?.points).toBe(4);
  expect(await postInfo('t3_first')).toEqual({
    kind: 'round',
    clue: 'first',
    conceptLeft: 'Hot',
    conceptRight: 'Cold',
    guessCount: 1,
    author: 'one',
  });
  expect(await postInfo(undefined)).toEqual({ kind: 'hub' });
  expect(await postRoundView('t3_unknown', undefined)).toBeNull();
});

test('psychics get a spun target they cannot choose', async () => {
  const values = [0.25, 0.5, 0.9];
  let index = 0;
  const random = () => values[index++ % values.length] ?? 0;
  const draft = await draftOpen('psychic', random);
  expect(draft.target).toBe(90);
  expect(draft.sides).toEqual(DECK[draft.cardId]?.sides);
  const reopened = await draftOpen('psychic', () => 0.99);
  expect(reopened).toEqual(draft);
  const redrawn = await draftNewCard('psychic', () => 0.1);
  expect(redrawn.target).toBe(90);
  expect(redrawn.cardId).not.toBe(draft.cardId);
  expect((await draftConsume('psychic'))?.target).toBe(90);
  expect(await draftConsume('psychic')).toBeNull();
});

test('the daily five picks popular signals and tracks streaks', async () => {
  const day = Date.UTC(2026, 10, 27, 15);
  const ids: string[] = [];
  for (const target of [20, 40, 60, 80, 100, 120]) {
    ids.push((await submitRound(prompt(`t${target}`, target), 'psychic')).id);
  }
  await revealOf('fan', ids[5] ?? '', 120);
  const daily = await ensureDaily(day);
  expect(daily.created).toBe(true);
  expect(daily.ids).toHaveLength(5);
  expect(daily.ids[0]).toBe(ids[5]);
  expect((await ensureDaily(day)).created).toBe(false);
  for (const id of daily.ids) {
    await revealOf('player', id, 90);
    await recordDailyProgress('player', day);
  }
  expect(await isDailyComplete('player', daily.ids)).toBe(true);
  expect(await streakFor('player', day)).toEqual({ current: 1, best: 1 });
  expect(await streakFor('player', day + 3 * 86_400_000)).toEqual({
    current: 0,
    best: 1,
  });
});

test('starter signals are added once', async () => {
  expect((await seedStarters()).added).toBe(6);
  const again = await seedStarters();
  expect(again.added).toBe(0);
  expect(again.corrected).toBe(0);
  expect(await feedView('listener', 10)).toHaveLength(6);
});

test('mismatched starters are corrected unless already guessed', async () => {
  const bath = await submitRound(prompt('Bath water', 3), STARTER_AUTHOR);
  const ferret = await submitRound(prompt('Ferret', 3), STARTER_AUTHOR);
  await guessSubmit('listener', ferret.id, 90);
  const outcome = await seedStarters();
  expect(outcome.added).toBe(4);
  expect(outcome.corrected).toBe(1);
  expect(outcome.keptGuessed).toBe(1);
  expect((await roundGet(bath.id))?.target).toBe(124);
  expect((await roundGet(ferret.id))?.target).toBe(3);
});
