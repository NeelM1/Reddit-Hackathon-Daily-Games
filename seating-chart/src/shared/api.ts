export type ResultBadge = 'peacekeeper' | 'onpar' | 'seated';

export interface Streak {
  current: number;
  best: number;
  lastDay: number | null;
}

export interface SolveRecord {
  day: number;
  swaps: number;
  ms: number;
  result: ResultBadge;
  at: number;
  shared: boolean;
}

export interface ArchiveEntry {
  day: number;
  venueIndex: number;
  title: string;
  solved: ResultBadge | null;
}

export interface InitResponse {
  type: 'init';
  username: string | null;
  today: number;
  day: number;
  venueIndex: number;
  solves: number;
  record: SolveRecord | null;
  percentile: number | null;
  streak: Streak;
  archive: ArchiveEntry[];
  subscribed: boolean;
  subreddit: string;
}

export interface SolveRequest {
  day: number;
  final: number[];
  swaps: number;
  ms: number;
}

export interface SolveResponse {
  type: 'solve';
  record: SolveRecord;
  percentile: number;
  solves: number;
  streak: Streak;
  flair: string | null;
}

export interface ShareResponse {
  type: 'share';
  posted: boolean;
  message: string;
}

export interface SubscribeResponse {
  type: 'subscribe';
  ok: boolean;
}

export interface ErrorResponse {
  type: 'error';
  message: string;
}

export const badgeFor = (swaps: number, par: number): ResultBadge =>
  swaps < par ? 'peacekeeper' : swaps === par ? 'onpar' : 'seated';

export const BADGE_LABEL: Record<ResultBadge, string> = {
  peacekeeper: 'Peacekeeper',
  onpar: 'On Par',
  seated: 'Seated',
};

export const fmtTime = (ms: number): string => {
  const s = Math.max(0, Math.round(ms / 1000));
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;
};
