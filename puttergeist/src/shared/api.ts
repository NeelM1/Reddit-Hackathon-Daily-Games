import type { DayKey } from './date';
import type { HoleSpec } from './course';

/**
 * Client ⇄ server contract (same-origin fetch to `/api/*`).
 *
 *   GET  /api/init            → InitResponse
 *   GET  /api/leaderboard     → LeaderboardResponse
 *   POST /api/round/start     → RoundStartResponse   (body RoundStartRequest)
 *   POST /api/round/finish    → RoundFinishResponse  (body RoundFinishRequest)
 *   POST /api/share           → ShareResponse        (body ShareRequest)
 *   POST /api/holes/publish   → PublishHoleResponse  (body PublishHoleRequest)
 *
 * Every post is a "board": a daily hole (key = its day, YYYY-MM-DD) or a player-built hole
 * (key = h-<id>). Requests name the board they think they are on and the server checks it against
 * the post they came from.
 *
 * A round travels as its encoded shot list (`s1:…`). The server re-simulates it to get the
 * strokes and the clock, so a submitted score can never disagree with its ghost.
 */

export type StreakInfo = { count: number; best: number; lastDay: DayKey | null };

export type LeaderRow = { rank: number; userId: string; username: string; strokes: number; timeMs: number };

export type GhostEntry = {
  userId: string;
  username: string;
  rank: number;
  strokes: number;
  timeMs: number;
  shots: string;
  self: boolean;
};

export type DayStats = {
  /** rounds started */
  rounds: number;
  /** rounds holed out */
  finishes: number;
  golfers: number;
  aces: number;
  splashes: number;
  /** mean strokes of everyone's best round (0 when nobody has finished) */
  average: number;
};

export type PersonalBest = { strokes: number; timeMs: number; rank: number };

/** A hole a player built and posted. */
export type PlayerHole = {
  id: string;
  spec: HoleSpec;
  author: string;
  createdAt: number;
};

export type InitResponse = {
  type: 'init';
  /** which board this post is: the day for daily holes, h-<id> for player holes */
  board: string;
  /** set when this post is a player-built hole */
  hole: PlayerHole | null;
  /** player holes this user can still post today */
  buildsLeft: number;
  day: DayKey;
  dayNumber: number;
  today: DayKey;
  locked: boolean;
  loggedIn: boolean;
  userId: string | null;
  username: string | null;
  snoovatar: string | null;
  best: PersonalBest | null;
  streak: StreakInfo;
  stats: DayStats;
  top: LeaderRow[];
  rivals: LeaderRow[];
  total: number;
  ghosts: GhostEntry[];
  todayPostUrl: string | null;
  attemptsToday: number;
  shared: boolean;
};

export type LeaderboardResponse = { type: 'leaderboard'; board: string; total: number; top: LeaderRow[]; rivals: LeaderRow[] };

export type RoundStartRequest = { board: string };
export type RoundStartResponse = { type: 'round-start'; attemptsToday: number };

export type RoundFinishRequest = { board: string; shots: string };

export type RoundFinishResponse =
  | {
      type: 'round-finish';
      accepted: true;
      ranked: boolean;
      strokes: number;
      timeMs: number;
      sunk: boolean;
      isPB: boolean;
      previous: { strokes: number; timeMs: number } | null;
      rank: number;
      total: number;
      streak: StreakInfo;
      streakIncremented: boolean;
      top: LeaderRow[];
      rivals: LeaderRow[];
      stats: DayStats;
    }
  | { type: 'round-finish'; accepted: false; reason: string };

export type ShareRequest = { board: string };
export type ShareResponse = { type: 'share'; commentPosted: boolean; commentUrl: string | null; flair: string | null; message: string };

/** The builder's own holed-out round proves the hole can be finished. */
export type PublishHoleRequest = { spec: HoleSpec; shots: string };
export type PublishHoleResponse = { type: 'hole-published'; id: string; postId: string; url: string; asUser: boolean; buildsLeft: number };

export const BUILDS_PER_DAY = 5;

export type ErrorResponse = { type: 'error'; message: string };
