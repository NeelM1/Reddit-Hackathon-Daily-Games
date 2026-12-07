import type { DayKey } from './dates';
import type { PlacedBlock } from './shapes';

export interface StreakInfo {
  current: number;
  best: number;
  lastDate: DayKey | null;
}

export interface RecordInfo {
  height: number;
  /** null = the seeded house record from the Drafting Office. */
  username: string | null;
  blocks: PlacedBlock[];
}

export interface MyDay {
  best: number | null;
  attempts: number;
  shared: boolean;
  blocks: PlacedBlock[] | null;
}

export interface DayResponse {
  type: 'day';
  date: DayKey;
  today: DayKey;
  day: number;
  bp: number;
  username: string | null;
  me: MyDay;
  record: RecordInfo;
  players: number;
  /** Your 0-based rank by best height today, if you have one. */
  rank: number | null;
  par: number;
  streak: StreakInfo;
}

export interface LockRequest {
  date: DayKey;
  blocks: PlacedBlock[];
}

export interface LockResponse {
  type: 'lock';
  height: number;
  best: number;
  isBest: boolean;
  isRecord: boolean;
  /** 0-based rank by best height, or null when not saved. */
  rank: number | null;
  players: number;
  /** Share of other architects today with a lower best (0..100). null if first. */
  percentile: number | null;
  record: RecordInfo;
  streak: StreakInfo;
  flair: string | null;
  attempts: number;
  saved: boolean;
}

export interface AttemptRequest {
  date: DayKey;
}

export interface AttemptResponse {
  type: 'attempt';
  attempts: number;
}

export interface ShareRequest {
  date: DayKey;
}

export interface ShareResponse {
  type: 'share';
  posted: boolean;
  message: string;
}

export interface SubscribeResponse {
  type: 'subscribe';
  ok: boolean;
  message: string;
}

export interface ArchiveEntry {
  date: DayKey;
  day: number;
  bp: number;
  best: number | null;
}

export interface ArchiveResponse {
  type: 'archive';
  days: ArchiveEntry[];
}

export interface ErrorResponse {
  type: 'error';
  message: string;
}
