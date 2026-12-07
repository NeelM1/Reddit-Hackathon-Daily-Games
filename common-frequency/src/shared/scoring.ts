export const DIAL_MAX = 180;

export const BAND_WIDTH = 7;

export const BULLSEYE = 4;

export const SCORE_BANDS = [
  { halfWidth: BAND_WIDTH / 2, points: 4 },
  { halfWidth: BAND_WIDTH * 1.5, points: 3 },
  { halfWidth: BAND_WIDTH * 2.5, points: 2 },
];

export const HISTOGRAM_BUCKET = 5;

export const HISTOGRAM_SIZE = DIAL_MAX / HISTOGRAM_BUCKET;

export type Side = 'left' | 'right';

export const guessPoints = (target: number, guess: number): number => {
  const diff = Math.abs(target - guess);
  const band = SCORE_BANDS.find((b) => diff <= b.halfWidth);
  return band ? band.points : 0;
};

export const psychicPointsForGuess = (points: number): number =>
  points >= 2 ? 1 : 0;

export const sideOfTarget = (target: number, dial: number): Side | null =>
  target < dial ? 'left' : target > dial ? 'right' : null;

export const callPoints = (target: number, dial: number, call: Side): number =>
  guessPoints(target, dial) === BULLSEYE
    ? 0
    : sideOfTarget(target, dial) === call
      ? 1
      : 0;

export const histogramBucket = (value: number): number =>
  Math.min(
    HISTOGRAM_SIZE - 1,
    Math.max(0, Math.floor(value / HISTOGRAM_BUCKET))
  );

export const spinTarget = (random: number): number =>
  Math.round(random * DIAL_MAX * 10) / 10;

export const pointsEmoji = (points: number | null): string =>
  points === 4
    ? '🟦'
    : points === 3
      ? '🟥'
      : points === 2
        ? '🟨'
        : points === 0
          ? '⬛'
          : '⬜';

export const scoreLabel = (points: number): string =>
  points === 4
    ? 'Bullseye!'
    : points === 3
      ? 'So close!'
      : points === 2
        ? 'On frequency'
        : 'Lost in static';
