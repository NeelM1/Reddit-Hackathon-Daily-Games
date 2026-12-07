import type { DayKey } from './dates';
import type { Move, Tier } from './puzzle';
import type { Step } from './solver';

export interface PlayRecord {
  date: DayKey;
  moves: Move[];
  steps: Step[];
  declared: number;
  distance: number;
  points: number;
  /** Time on the clock when they declared. */
  ms: number;
  finishedAt: number;
  shared: boolean;
}

export interface Stats {
  players: number;
  /** [10 pts, 7 pts, 5 pts, 0 pts] */
  dist: [number, number, number, number];
}

export interface StreakInfo {
  current: number;
  best: number;
  lastDate: DayKey | null;
}

export interface InitResponse {
  type: 'init';
  username: string | null;
  date: DayKey;
  today: DayKey;
  number: number;
  tier: Tier;
  tiles: number[];
  target: number;
  play: PlayRecord | null;
  /** The board's shortest working, only once you've declared. */
  solution: Step[] | null;
  stats: Stats;
  streak: StreakInfo;
  /** date → points scored, for every board this player has finished. */
  history: Record<DayKey, number>;
}

export interface DeclareRequest {
  date: DayKey;
  moves: Move[];
  /** Slot of the tile being declared. */
  pick: number;
  ms: number;
}

export interface DeclareResponse {
  type: 'declare';
  play: PlayRecord;
  solution: Step[];
  stats: Stats;
  streak: StreakInfo;
  history: Record<DayKey, number>;
  flair: string | null;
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
