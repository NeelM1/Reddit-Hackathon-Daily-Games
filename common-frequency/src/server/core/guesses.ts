import { redis } from '@devvit/web/server';
import {
  callPoints,
  guessPoints,
  HISTOGRAM_SIZE,
  histogramBucket,
  psychicPointsForGuess,
} from '../../shared/scoring';
import type { Side } from '../../shared/scoring';
import type { GuessResult, RevealData } from '../../shared/types';
import { keys } from './keys';
import { roundGet } from './rounds';
import type { RoundRecord } from './rounds';

export type GuessOutcome =
  | { status: 'ok'; result: GuessResult }
  | { status: 'alreadyGuessed'; result: GuessResult }
  | { status: 'noSuchRound' }
  | { status: 'authorCannotGuess' };

export type CallOutcome =
  | { status: 'ok'; reveal: RevealData }
  | { status: 'noSuchRound' }
  | { status: 'notGuessed' };

const asSide = (value: string | undefined): Side | null =>
  value === 'left' || value === 'right' ? value : null;

const percentBeaten = (
  stats: Record<string, string>,
  points: number | null,
  guessCount: number
): number | null => {
  if (points === null || guessCount < 2) return null;
  const fewer = [0, 2, 3, 4]
    .filter((value) => value < points)
    .reduce((sum, value) => sum + Number(stats[`p${value}`] ?? '0'), 0);
  return Math.round((fewer / (guessCount - 1)) * 100);
};

export const buildReveal = async (
  round: RoundRecord,
  username: string | undefined
): Promise<RevealData> => {
  const stats = await redis.hGetAll(keys.stats(round.id));
  const guessCount = Number(stats.count ?? '0');
  const sumTenths = Number(stats.sumTenths ?? '0');
  const average =
    guessCount > 0 ? Math.round(sumTenths / guessCount) / 10 : null;
  const [rawGuess, rawCrowd, rawCall] = username
    ? await Promise.all([
        redis.hGet(keys.guesses(round.id), username),
        redis.hGet(keys.crowd(round.id), username),
        redis.hGet(keys.calls(round.id), username),
      ])
    : [undefined, undefined, undefined];
  const yourGuess = rawGuess !== undefined ? Number(rawGuess) : null;
  const points =
    yourGuess !== null ? guessPoints(round.target, yourGuess) : null;
  const crowdBefore = rawCrowd !== undefined ? Number(rawCrowd) : null;
  const call = asSide(rawCall);
  return {
    target: round.target,
    yourGuess,
    points,
    average,
    guessCount,
    onFrequency: Number(stats.onFrequency ?? '0'),
    bullseyes: Number(stats.p4 ?? '0'),
    histogram: Array.from({ length: HISTOGRAM_SIZE }, (_, index) =>
      Number(stats[`h${index}`] ?? '0')
    ),
    crowdBefore,
    call,
    callPoints:
      call !== null && crowdBefore !== null
        ? callPoints(round.target, crowdBefore, call)
        : null,
    beatPercent: percentBeaten(stats, points, guessCount),
  };
};

export const pendingCallFor = async (
  roundId: string,
  username: string | undefined
): Promise<number | null> => {
  if (!username) return null;
  const [crowd, call] = await Promise.all([
    redis.hGet(keys.crowd(roundId), username),
    redis.hGet(keys.calls(roundId), username),
  ]);
  return crowd !== undefined && call === undefined ? Number(crowd) : null;
};

const resultFor = async (
  round: RoundRecord,
  username: string
): Promise<GuessResult> => {
  const pending = await pendingCallFor(round.id, username);
  return pending !== null
    ? { status: 'awaitingCall', crowd: pending }
    : { status: 'revealed', reveal: await buildReveal(round, username) };
};

export const guessSubmit = async (
  username: string,
  roundId: string,
  value: number
): Promise<GuessOutcome> => {
  const round = await roundGet(roundId);
  if (!round) return { status: 'noSuchRound' };
  if (round.author === username) return { status: 'authorCannotGuess' };
  const rounded = Math.round(value * 10) / 10;
  const added = await redis.hSetNX(
    keys.guesses(round.id),
    username,
    String(rounded)
  );
  if (added === 0) {
    return {
      status: 'alreadyGuessed',
      result: await resultFor(round, username),
    };
  }
  const before = await redis.hGetAll(keys.stats(round.id));
  const priorCount = Number(before.count ?? '0');
  if (priorCount > 0) {
    const crowd = Math.round(Number(before.sumTenths ?? '0') / priorCount) / 10;
    await redis.hSet(keys.crowd(round.id), { [username]: String(crowd) });
  }
  const points = guessPoints(round.target, rounded);
  const statsKey = keys.stats(round.id);
  await redis.hIncrBy(statsKey, 'sumTenths', Math.round(rounded * 10));
  await redis.hIncrBy(statsKey, 'count', 1);
  await redis.hIncrBy(statsKey, `p${points}`, 1);
  await redis.hIncrBy(statsKey, `h${histogramBucket(rounded)}`, 1);
  if (points >= 2) {
    await redis.hIncrBy(statsKey, 'onFrequency', 1);
  }
  await redis.zIncrBy(keys.leaderboard, username, points);
  const bonus = psychicPointsForGuess(points);
  if (bonus > 0) {
    await redis.zIncrBy(keys.leaderboard, round.author, bonus);
    await redis.zIncrBy(keys.psychics, round.author, bonus);
  }
  return { status: 'ok', result: await resultFor(round, username) };
};

export const guessCall = async (
  username: string,
  roundId: string,
  side: Side
): Promise<CallOutcome> => {
  const round = await roundGet(roundId);
  if (!round) return { status: 'noSuchRound' };
  const guessed = await redis.hGet(keys.guesses(round.id), username);
  if (guessed === undefined) return { status: 'notGuessed' };
  const crowd = await redis.hGet(keys.crowd(round.id), username);
  if (crowd !== undefined) {
    const added = await redis.hSetNX(keys.calls(round.id), username, side);
    if (added === 1) {
      const earned = callPoints(round.target, Number(crowd), side);
      if (earned > 0) {
        await redis.zIncrBy(keys.leaderboard, username, earned);
      }
    }
  }
  return { status: 'ok', reveal: await buildReveal(round, username) };
};
