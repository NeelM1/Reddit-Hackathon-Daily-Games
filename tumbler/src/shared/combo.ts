/**
 * The daily combination and the pin feedback rules. Shared by server (authoritative),
 * local harness and the logged-out fallback so they always agree.
 */
import { hashString, mulberry32 } from './rng';
import type { DayKey } from './dates';

export const DIAL_SIZE = 40;
export const PIN_COUNT = 3;
export const MAX_TRIES = 5;
export const HOT_RANGE = 3;
export const WARM_RANGE = 8;

export type Combo = readonly [number, number, number];
export type PinStatus = 'locked' | 'hot' | 'warm' | 'cold';
/** Which way the target lies from the guess: 1 = higher, -1 = lower, 0 = exact. */
export type Direction = 1 | -1 | 0;

export interface PinReading {
  value: number;
  status: PinStatus;
  dir: Direction;
}

export interface Attempt {
  guess: Combo;
  pins: readonly [PinReading, PinReading, PinReading];
}

/**
 * Three numbers 0–39, seeded by the UTC date. Neighbouring pins are kept at least 3 apart so a
 * single reading can't be confused with a neighbour, and no pin is 0 (a dial's rest position).
 */
export const comboFor = (date: DayKey): Combo => {
  const rng = mulberry32(hashString(`tumbler/v1/${date}`));
  const out: number[] = [];
  while (out.length < PIN_COUNT) {
    const n = 1 + Math.floor(rng() * (DIAL_SIZE - 1));
    const prev = out[out.length - 1];
    if (prev !== undefined && Math.abs(prev - n) < 3) continue;
    out.push(n);
  }
  return [out[0]!, out[1]!, out[2]!];
};

/** Linear distance on the 0–39 scale (the dial wraps visually, the numbers don't). */
export const readPin = (guess: number, target: number): PinReading => {
  const d = target - guess;
  const a = Math.abs(d);
  const status: PinStatus = a === 0 ? 'locked' : a <= HOT_RANGE ? 'hot' : a <= WARM_RANGE ? 'warm' : 'cold';
  return { value: guess, status, dir: d === 0 ? 0 : d > 0 ? 1 : -1 };
};

export const readAttempt = (guess: Combo, combo: Combo): Attempt => ({
  guess,
  pins: [readPin(guess[0], combo[0]), readPin(guess[1], combo[1]), readPin(guess[2], combo[2])],
});

export const isCracked = (a: Attempt): boolean => a.pins.every((p) => p.status === 'locked');

export const isPinValue = (v: unknown): v is number => Number.isInteger(v) && (v as number) >= 0 && (v as number) < DIAL_SIZE;

export const parseGuess = (raw: unknown): Combo | null =>
  Array.isArray(raw) && raw.length === PIN_COUNT && raw.every(isPinValue) ? [raw[0] as number, raw[1] as number, raw[2] as number] : null;

/** Values each pin must keep: once a pin locks it stays locked. */
export const lockedPins = (attempts: readonly Attempt[]): (number | null)[] =>
  [0, 1, 2].map((i) => {
    const hit = attempts.find((a) => a.pins[i]!.status === 'locked');
    return hit ? hit.guess[i]! : null;
  });
