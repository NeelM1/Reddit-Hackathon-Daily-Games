import type { DateKey } from './dates';
import type { Badge } from './scoring';

export type P = { x: number; y: number };

export interface StreakInfo {
  current: number;
  best: number;
  lastDate: DateKey | null;
}

export interface PlayRecord {
  date: DateKey;
  pings: P[];
  pin: P;
  offset: number;
  score: number;
  accuracyPts: number;
  efficiencyPts: number;
  badge: Badge;
  completedAt: number;
  shared: boolean;
}

export interface ArchiveEntry {
  date: DateKey;
  day: number;
  roomIndex: number;
  score: number | null;
}

export interface DayResponse {
  type: 'day';
  date: DateKey;
  today: DateKey;
  day: number;
  roomIndex: number;
  username: string | null;
  record: PlayRecord | null;
  streak: StreakInfo;
  players: number;
  /** Community ping sets — only sent once you've finished this day. */
  heat: P[][] | null;
  percentile: number | null;
  subscribed: boolean;
  archive: ArchiveEntry[];
}

export interface SubmitRequest {
  date: DateKey;
  pings: P[];
  pin: P;
}

export interface SubmitResponse {
  type: 'submit';
  record: PlayRecord;
  streak: StreakInfo;
  players: number;
  percentile: number | null;
  heat: P[][];
  flair: string | null;
}

export interface SimpleResponse {
  type: 'ok';
  ok: boolean;
  message: string;
}

export interface ErrorResponse {
  type: 'error';
  message: string;
}
