/** Deterministic starter ping sets so the community heatmap isn't empty on a fresh subreddit. */
import type { P } from './api';
import { isFloor, lineOfSight, segmentsOf } from './geometry';
import type { Room } from './rooms';

export const mulberry = (seed: number) => {
  let s = seed >>> 0 || 1;
  return () => {
    s = (s + 0x6d2b79f5) >>> 0;
    let t = s;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
};

const hash = (s: string) => {
  let h = 2166136261;
  for (let i = 0; i < s.length; i++) h = Math.imul(h ^ s.charCodeAt(i), 16777619);
  return h >>> 0;
};

export const SEED_SETS = 8;

export const seedPings = (room: Room, date: string): P[][] => {
  const r = mulberry(hash(`${date}:${room.code}`));
  const segs = segmentsOf(room);
  const pick = (test: (p: P) => boolean, cx: number, cy: number, spread: number): P => {
    for (let k = 0; k < 400; k++) {
      const p = { x: Math.round(cx + (r() * 2 - 1) * spread), y: Math.round(cy + (r() * 2 - 1) * spread) };
      if (p.x > 12 && p.y > 12 && p.x < 588 && p.y < 588 && isFloor(room, p.x, p.y, 8) && test(p)) return p;
    }
    return { x: 300, y: 300 };
  };
  const sets: P[][] = [];
  for (let i = 0; i < SEED_SETS; i++) {
    const n = 1 + Math.floor(r() * r() * 5);
    const set: P[] = [pick(() => true, 300, 300, 130)];
    for (let k = 1; k < n - 1; k++) set.push(pick(() => true, 300, 300, 280));
    if (n > 1) {
      // Most players' last ping found the signal.
      const found = r() < 0.7;
      set.push(pick((p) => !found || (Math.hypot(p.x - room.target.x, p.y - room.target.y) > 60 && lineOfSight(room, segs, p, room.target)), room.target.x, room.target.y, found ? 200 : 280));
    }
    sets.push(set);
  }
  return sets;
};
