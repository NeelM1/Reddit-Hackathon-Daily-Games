import type { RuleStatus } from './engine/constraints';
import type { SlotKey } from './engine/dates';
import type { Puzzle } from './engine/generator';
import type { Placement } from './engine/geometry';

export interface StreakInfo {
  current: number;
  best: number;
  lastDate: SlotKey | null;
}

export interface LeaderboardEntry {
  rank: number;
  username: string;
  elapsedMs: number;
}

/** A player's locked result for one day. */
export interface PlayRecord {
  date: SlotKey;
  placements: Placement[];
  passed: boolean;
  results: RuleStatus[];
  elapsedMs: number;
  packedAt: number;
  rank: number | null;
  shared: boolean;
}

export interface InitResponse {
  type: 'init';
  username: string | null;
  date: SlotKey;
  puzzleNumber: number;
  puzzle: Puzzle;
  /** Present once the player has packed this day; then `solution` is included too. */
  userState: PlayRecord | null;
  solution: Placement[] | null;
  streak: StreakInfo;
  leaderboard: LeaderboardEntry[];
  players: number;
}

export interface PackRequest {
  date: SlotKey;
  placements: Placement[];
  elapsedMs: number;
}

export interface PackResponse {
  type: 'pack';
  passed: boolean;
  results: RuleStatus[];
  solution: Placement[];
  streak: StreakInfo;
  rank: number | null;
  record: PlayRecord;
  leaderboard: LeaderboardEntry[];
}

export interface ShareRequest {
  date: SlotKey;
}

export interface ShareResponse {
  type: 'share';
  posted: boolean;
  message: string;
}

export interface ErrorResponse {
  type: 'error';
  message: string;
}
