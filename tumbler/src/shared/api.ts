import type { Attempt, Combo } from './combo';
import type { DayKey } from './dates';

export type PlayStatus = 'playing' | 'cracked' | 'locked';

export interface PlayRecord {
  date: DayKey;
  attempts: Attempt[];
  status: PlayStatus;
  finishedAt: number | null;
  shared: boolean;
}

export interface Stats {
  /** Players who pulled the lever at least once. */
  players: number;
  /** dist[i] = players who cracked it on try i+1. */
  dist: number[];
  failed: number;
}

export interface StreakInfo {
  current: number;
  best: number;
  lastDate: DayKey | null;
}

export interface ShelfEntry {
  date: DayKey;
  vaultId: number;
  tries: number;
}

export interface InitResponse {
  type: 'init';
  username: string | null;
  date: DayKey;
  today: DayKey;
  number: number;
  vaultId: number;
  play: PlayRecord | null;
  /** Only once this vault is finished. */
  combo: Combo | null;
  stats: Stats;
  streak: StreakInfo;
  shelf: ShelfEntry[];
  history: Record<DayKey, PlayStatus>;
}

export interface CrackRequest {
  date: DayKey;
  guess: Combo;
}

export interface CrackResponse {
  type: 'crack';
  attempt: Attempt;
  play: PlayRecord;
  combo: Combo | null;
  stats: Stats;
  streak: StreakInfo;
  shelf: ShelfEntry[];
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
