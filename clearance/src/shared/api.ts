import type { SlotKey } from './dates';
import type { PublicTray } from './types';

export type TrayStatus = 'perfect' | 'warning' | 'breach';
export type TrayAction = 'clear' | 'search';

export interface RevealItem {
  uid: string;
  name: string;
  reason: string;
}

export interface TrayResult {
  index: number;
  action: TrayAction;
  status: TrayStatus;
  explanation: string;
  confiscated: string[];
  /** Every prohibited item in the tray (revealed after the decision). */
  contraband: RevealItem[];
  missedItems: RevealItem[];
  falseConfiscations: RevealItem[];
}

export interface StreakInfo {
  current: number;
  best: number;
  lastDate: SlotKey | null;
}

export interface PlayRecord {
  date: SlotKey;
  results: TrayResult[];
  score: number | null;
  completedAt: number | null;
  rank: number | null;
  shared: boolean;
}

export interface LeaderboardEntry {
  rank: number;
  username: string;
  score: number;
}

export interface ShiftResponse {
  type: 'shift';
  date: SlotKey;
  number: number;
  username: string | null;
  trays: PublicTray[];
  progress: PlayRecord | null;
  streak: StreakInfo;
  leaderboard: LeaderboardEntry[];
  players: number;
}

export interface DecideRequest {
  date: SlotKey;
  trayIndex: number;
  action: TrayAction;
  confiscatedItemIds: string[];
}

export interface FinalSummary {
  score: number;
  streak: StreakInfo;
  rank: number | null;
  leaderboard: LeaderboardEntry[];
  players: number;
}

export interface DecideResponse {
  type: 'decide';
  status: TrayStatus;
  explanation: string;
  missedItems: RevealItem[];
  falseConfiscations: RevealItem[];
  result: TrayResult;
  record: PlayRecord | null;
  final: FinalSummary | null;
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
