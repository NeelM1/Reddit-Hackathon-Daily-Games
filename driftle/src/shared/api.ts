import type { DayKey } from './date';
import type { Livery } from './livery';

/**
 * Client ⇄ server contract. The webview calls same-origin `/api/*` endpoints with fetch()
 * (Devvit Web's replacement for the legacy postMessage bridge).
 *
 *   GET  /api/init                 → InitResponse          (everything needed for first paint)
 *   GET  /api/leaderboard?day=     → LeaderboardResponse
 *   GET  /api/ghosts?day=          → GhostsResponse        (refresh the swarm after a new PB)
 *   POST /api/run/start            → RunStartResponse      (body RunStartRequest)
 *   POST /api/run/finish           → RunFinishResponse     (body RunFinishRequest)
 *   POST /api/livery               → LiveryResponse        (body LiveryRequest)
 *   POST /api/share                → ShareResponse         (body ShareRequest)
 */

export type StreakInfo = { count: number; best: number; lastDay: DayKey | null };

export type LeaderRow = {
  rank: number;
  userId: string;
  username: string;
  timeMs: number;
  topSpeedMph: number;
};

export type GhostEntry = {
  userId: string;
  username: string;
  rank: number;
  timeMs: number;
  livery: Livery;
  ghost: string;
  self: boolean;
};

export type DayStats = {
  drives: number;
  finishes: number;
  resets: number;
  wrecks: number;
  driftMeters: number;
  drifters: number;
};

export type PodiumEntry = {
  rank: number;
  username: string;
  timeMs: number;
  livery: Livery;
};

export type Recap = {
  day: DayKey;
  dayNumber: number;
  stats: DayStats;
  podium: PodiumEntry[];
  grinder: { username: string; attempts: number } | null;
  topSpeed: { username: string; mph: number } | null;
  nextDay: DayKey;
  nextPostUrl: string | null;
};

export type PersonalBest = {
  timeMs: number;
  splitsMs: [number, number, number];
  rank: number;
};

export type InitResponse = {
  type: 'init';
  day: DayKey;
  dayNumber: number;
  today: DayKey;
  locked: boolean;
  loggedIn: boolean;
  userId: string | null;
  username: string | null;
  livery: Livery;
  pb: PersonalBest | null;
  streak: StreakInfo;
  stats: DayStats;
  top: LeaderRow[];
  rivals: LeaderRow[];
  ghosts: GhostEntry[];
  recap: Recap | null;
  todayPostUrl: string | null;
  attemptsToday: number;
  /** Sector splits of today's #1, for the Wordle-style sector strip. */
  leaderSplitsMs: [number, number, number] | null;
};

export type LeaderboardResponse = {
  type: 'leaderboard';
  day: DayKey;
  total: number;
  top: LeaderRow[];
  rivals: LeaderRow[];
  me: LeaderRow | null;
};

export type GhostsResponse = { type: 'ghosts'; day: DayKey; ghosts: GhostEntry[] };

/** Counters accumulated client-side between server calls (so instant retries cost nothing). */
export type TelemetryDelta = { resets: number; wrecks: number; driftMeters: number };

export type RunStartRequest = { day: DayKey; delta: TelemetryDelta };
export type RunStartResponse = { type: 'run-start'; journeyId: string; attemptsToday: number };

export type RunFinishRequest = {
  day: DayKey;
  timeMs: number;
  splitsMs: [number, number, number];
  topSpeedMph: number;
  /** Seconds spent in each gear 1–5. */
  gearSeconds: [number, number, number, number, number];
  ghost: string;
  delta: TelemetryDelta;
  journeyId: string | null;
};

export type RunFinishResponse =
  | {
      type: 'run-finish';
      accepted: true;
      ranked: boolean;
      timeMs: number;
      splitsMs: [number, number, number];
      isPB: boolean;
      previousPbMs: number | null;
      pbSplitsMs: [number, number, number] | null;
      rank: number;
      total: number;
      streak: StreakInfo;
      streakIncremented: boolean;
      top: LeaderRow[];
      rivals: LeaderRow[];
      leaderSplitsMs: [number, number, number] | null;
    }
  | { type: 'run-finish'; accepted: false; reason: string };

export type LiveryRequest = { livery: Livery };
export type LiveryResponse = { type: 'livery'; livery: Livery };

export type ShareRequest = { day: DayKey };
export type ShareResponse = {
  type: 'share';
  commentPosted: boolean;
  commentUrl: string | null;
  flair: string | null;
  message: string;
};

export type RunAbortRequest = { day: DayKey; ghost: string };
export type RunAbortResponse = { type: 'run-abort'; archived: boolean };

/** One archived attempt for the recap swarm (5 Hz ghost, base paint color). */
export type RecapRun = { ghost: string; color: string; finished: boolean };

/**
 * GET /api/recap/runs?day=&cursor=  — pages through every attempt of a finished day.
 * The first page (cursor 0) also carries the top-5 ghosts and the total count.
 */
export type RecapRunsResponse = {
  type: 'recap-runs';
  day: DayKey;
  runs: RecapRun[];
  cursor: number;
  total: number;
  top: GhostEntry[];
};

export type ErrorResponse = { type: 'error'; message: string };
