/**
 * The puzzle module. Every sketch was drawn by PenGPT (greydanus/pengpt, Apache-2.0) from its prompt;
 * gen/pack.py picks one drawing per prompt and writes the packed tables in ./data.
 *
 * Daily puzzles are served by UTC date: #1 is EPOCH (2026-12-06), one per day, in the order pack.py
 * scheduled them (easy single objects early in the week, scenes midweek, impossible things at the
 * weekend). After the list runs out it starts again from the top with new numbers.
 */
import { DAILY, PRACTICE, type PackedPuzzle } from './data/puzzles.data';
import { boardNumber, isPlayableDay } from './dates';
import { decodeInk } from './ink';
import type { DailyPuzzle, StrokePoint, Tier } from './types';
import { b64ToInt8 } from './vec';

export type { DailyPuzzle, StrokePoint } from './types';

const unmask = (s: string): string => {
  const b = b64ToInt8(s);
  let out = '';
  for (let i = 0; i < b.length; i++) out += String.fromCharCode((b[i]! & 255) ^ ((90 + i * 7) & 255));
  return out;
};

const parseAnchors = (s: string): Record<string, number> => {
  const out: Record<string, number> = {};
  for (const part of s.split('|')) {
    const at = part.lastIndexOf('=');
    if (at > 0) out[part.slice(0, at)] = Number(part.slice(at + 1));
  }
  return out;
};

const parseGhosts = (s: string): Record<string, StrokePoint[]> => {
  const out: Record<string, StrokePoint[]> = {};
  if (!s) return out;
  for (const part of s.split('|')) {
    const at = part.indexOf('=');
    if (at > 0) out[part.slice(0, at)] = decodeInk(part.slice(at + 1));
  }
  return out;
};

export interface PuzzleExtra {
  tier: Tier;
  /** The puzzle prompt's reader vector on the word table's axes (int8, base64). */
  vec: string;
  /** Reader cosine that maps to 0%: the 75th percentile against unrelated concepts. */
  floor: number;
}

const cache = new Map<string, DailyPuzzle & PuzzleExtra>();

const build = (p: PackedPuzzle, id: number, date: string): DailyPuzzle & PuzzleExtra => ({
  id,
  date,
  prompt: unmask(p.p),
  category: p.c,
  strokes: decodeInk(p.ink),
  semanticAnchors: parseAnchors(p.a),
  ghostPresets: parseGhosts(p.g),
  tier: p.t,
  vec: p.v,
  floor: p.f,
});

export const PRACTICE_COUNT = PRACTICE.length;
export const DAILY_COUNT = DAILY.length;

export const isPractice = (key: string): boolean => /^practice-\d+$/.test(key);

/** The puzzle for a daily key ("YYYY-MM-DD", not in the future) or a practice key ("practice-1"). */
export const puzzleByKey = (key: string): (DailyPuzzle & PuzzleExtra) | null => {
  const hit = cache.get(key);
  if (hit) return hit;
  let built: (DailyPuzzle & PuzzleExtra) | null = null;
  if (isPractice(key)) {
    const i = Number(key.slice(9)) - 1;
    const p = PRACTICE[i];
    if (p) built = build(p, i + 1, key);
  } else if (isPlayableDay(key)) {
    const n = boardNumber(key);
    const p = DAILY[(n - 1) % DAILY.length];
    if (p) built = build(p, n, key);
  }
  if (built) cache.set(key, built);
  return built;
};

/** Daily puzzle #n regardless of date (tests and tools only; the server serves by date). */
export const dailyByNumber = (n: number): DailyPuzzle & PuzzleExtra => build(DAILY[(n - 1) % DAILY.length]!, n, `#${n}`);

export const tierOfKey = (key: string): Tier => puzzleByKey(key)?.tier ?? 1;

export const practiceKeys = (): string[] => PRACTICE.map((_, i) => `practice-${i + 1}`);
