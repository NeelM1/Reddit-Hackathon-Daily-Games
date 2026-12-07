import type { DayKey } from '../../shared/date';

/**
 * Redis schema (each subreddit installation has its own namespace).
 *
 * Per-day keys (expire 45 days after the day ends):
 *   d:{day}:lb        ZSET  userId → best time (ms). Ascending score = rank.
 *   d:{day}:runs      HASH  userId → RunRecord JSON (username, splits, top speed, gears…)
 *   d:{day}:ghosts    HASH  userId → encoded PB ghost (`g1:…`, ≈1–2 KB)
 *   d:{day}:attempts  ZSET  userId → runs started today (Most Dedicated Grinder)
 *   d:{day}:stats     HASH  drives | finishes | resets | wrecks | driftDm (decimetres)
 *   d:{day}:locked    STR   "1" once the day is finalized (board frozen)
 *   d:{day}:recap     STR   Recap JSON written by the 00:00 UTC rollover
 *   d:{day}:shared    HASH  userId → commentId (one "Post Run" comment per driver per day)
 *   d:{day}:replays   HASH  `${userId}:${n}` → {g: 5 Hz ghost, c: base color, f: finished}
 *                           every attempt by every driver, for the recap swarm replay
 *   d:{day}:replaySeq HASH  userId → attempts archived (per-driver counter / cap)
 *
 * Global keys:
 *   liveries          HASH  userId → Livery JSON
 *   streaks           HASH  userId → StreakRecord JSON
 *   names             HASH  userId → last seen username (for grinder / recap lookups)
 *   posts:byDay       HASH  day → postId
 *   posts:byId        HASH  postId → day
 *   rollover:{day}    STR   NX guard so the recap for {day} is only posted once
 */
export const K = {
  leaderboard: (day: DayKey) => `d:${day}:lb`,
  runs: (day: DayKey) => `d:${day}:runs`,
  ghosts: (day: DayKey) => `d:${day}:ghosts`,
  attempts: (day: DayKey) => `d:${day}:attempts`,
  stats: (day: DayKey) => `d:${day}:stats`,
  locked: (day: DayKey) => `d:${day}:locked`,
  recap: (day: DayKey) => `d:${day}:recap`,
  shared: (day: DayKey) => `d:${day}:shared`,
  replays: (day: DayKey) => `d:${day}:replays`,
  replaySeq: (day: DayKey) => `d:${day}:replaySeq`,
  rolloverGuard: (day: DayKey) => `rollover:${day}`,
  liveries: 'liveries',
  streaks: 'streaks',
  names: 'names',
  postsByDay: 'posts:byDay',
  postsById: 'posts:byId',
} as const;

export const DAY_KEY_TTL_SECONDS = 60 * 60 * 24 * 45;

export const dayKeys = (day: DayKey): string[] => [
  K.leaderboard(day),
  K.runs(day),
  K.ghosts(day),
  K.attempts(day),
  K.stats(day),
  K.locked(day),
  K.recap(day),
  K.shared(day),
  K.replays(day),
  K.replaySeq(day),
];
