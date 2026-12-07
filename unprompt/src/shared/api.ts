import type { Category, Tier } from './types';

/** A daily key "YYYY-MM-DD" or a practice key "practice-1".."practice-7". */
export type PuzzleKey = string;

export const MAX_GUESSES = 5;
export const WIN_SCORE = 95;
export const WORDS_HINT_AFTER = 2;
export const INK_HINT_AFTER = 3;

export interface GuessRecord {
  text: string;
  norm: string;
  score: number;
  exact: boolean;
  /** Encoded ink (src/shared/ink.ts) of the first strokes PenGPT drew for this guess. */
  ghost: string;
  /** What the ghost was actually drawn from (the guess itself, or the nearest concept PenGPT drew). */
  ghostLabel: string;
}

export interface PlayRecord {
  key: PuzzleKey;
  guesses: GuessRecord[];
  hints: { words: boolean; ink: boolean };
  status: 'playing' | 'won' | 'lost';
  startedAt: number;
  finishedAt: number | null;
  shared: boolean;
}

export interface StreakInfo {
  current: number;
  best: number;
  lastDate: string | null;
}

export interface Stats {
  players: number;
  wins: number;
  /** Wins on guess 1..5. */
  dist: [number, number, number, number, number];
}

export interface HintView {
  wordCount: number | null;
  blanks: string[] | null;
  strokeCount: number | null;
}

export interface PuzzleView {
  key: PuzzleKey;
  number: number;
  practice: boolean;
  category: Category;
  tier: Tier;
  ink: string;
  strokeCount: number;
}

export interface InitResponse {
  type: 'init';
  username: string | null;
  today: string;
  puzzle: PuzzleView;
  play: PlayRecord | null;
  hints: HintView;
  /** The prompt, once the puzzle is finished. */
  reveal: string | null;
  stats: Stats;
  streak: StreakInfo;
  history: Record<string, 'won' | 'lost'>;
}

export interface GuessResponse {
  type: 'guess';
  guess: GuessRecord;
  play: PlayRecord;
  hints: HintView;
  reveal: string | null;
  stats: Stats;
  streak: StreakInfo;
  history: Record<string, 'won' | 'lost'>;
  flair: string | null;
}

export interface HintResponse {
  type: 'hint';
  play: PlayRecord;
  hints: HintView;
}

export interface MessageResponse {
  type: 'message';
  ok: boolean;
  message: string;
}

export interface ErrorResponse {
  type: 'error';
  message: string;
}
