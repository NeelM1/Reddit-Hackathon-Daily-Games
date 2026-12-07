/**
 * Rules of Blend In. Each Reddit post is one numbered scene (#1, #2, ...). While it's open,
 * each Redditor hides in it once (as their Reddit avatar, painted to vanish into the photo).
 * Then they're dealt three other players' hides and get a minute to find each one.
 * The top 3 of the day are the hides found least often.
 */
import { MAX_SIZE, MIN_SIZE, POSE_IDS, SCENE_H, SCENE_W, type Figure, type PoseId } from './figure';
import { SCENES } from './scenes';

/** How long each scene takes hides and finds after it's posted. */
export const OPEN_MS = 24 * 3600 * 1000;
/** A new scene is posted this often (scenes overlap: each stays open for OPEN_MS). */
export const POST_EVERY_MS = 12 * 3600 * 1000;
/** Preparation: time to place, pose and paint. */
export const PREP_MS = 4 * 60 * 1000;
/** Time to find one hide. */
export const FIND_MS = 60 * 1000;
/** Hides dealt per ballot. */
export const BALLOT_SIZE = 3;
/** Reports that take a hide out of play. */
export const FLAG_LIMIT = 3;
/** Saved palette swatches ("theme"). */
export const THEME_SLOTS = 10;
/** Paint texture upload cap (a JPEG data URL). */
export const PAINT_MAX = 700_000;

export const isNum = (n: unknown): n is number => typeof n === 'number' && Number.isInteger(n) && n >= 1 && n < 1e6;

export const sceneFor = (num: number) => SCENES[(num - 1) % SCENES.length]!;

export type SceneMeta = { num: number; created: number; closes: number };
export const isOpen = (m: SceneMeta, now = Date.now()) => now < m.closes;

export type Hide = Figure & {
  id: string;
  num: number;
  userId: string;
  username: string | null;
  /** JPEG data URL of the painted body texture, in local body space. */
  paint: string;
  /** 0..1 shine. */
  metal: number;
  /** 0..1 surface grain. */
  rough: number;
  created: number;
};

/** What finders receive: no name until the attempt is over. */
export type HideView = Omit<Hide, 'userId' | 'username'>;

export type HideStats = { attempts: number; found: number; timeSum: number };

/**
 * Hiddenness, 0..1, higher = found less. The share of attempts that failed, smoothed with one
 * virtual find and one virtual escape so a single lucky escape doesn't top the board. Among equal
 * escape rates, hides that took longer to find rank higher.
 */
export const hiddenness = (s: HideStats) =>
  (s.attempts - s.found + 1) / (s.attempts + 2) + (s.found ? s.timeSum / s.found / FIND_MS : 1) * 0.001;

const num01 = (v: unknown) => typeof v === 'number' && Number.isFinite(v) && v >= 0 && v <= 1;

/** Checks a submitted hide. Returns an error message, or null when it's fine. */
export function checkHide(b: Record<string, unknown>): string | null {
  if (b.kind !== undefined && b.kind !== 'mannequin' && b.kind !== 'avatar' && b.kind !== 'snoo') return 'Bad body.';
  if (b.kind === 'snoo' && !(typeof b.yaw === 'number' && Number.isFinite(b.yaw) && Math.abs(b.yaw) <= Math.PI + 0.01)) return 'Bad turn.';
  if (b.kind !== 'avatar' && !POSE_IDS.includes(b.pose as PoseId)) return 'Pick a pose.';
  const { x, y, size, rot } = b as Record<string, number>;
  if (![x, y, size, rot].every((v) => typeof v === 'number' && Number.isFinite(v))) return 'Your body got lost. Try again.';
  if (x! < 0 || x! > SCENE_W || y! < 0 || y! > SCENE_H) return 'Stay inside the picture.';
  if (size! < MIN_SIZE || size! > MAX_SIZE) return 'That size is out of range.';
  if (typeof b.flip !== 'boolean') return 'Bad flip.';
  if (!num01(b.metal) || !num01(b.rough)) return 'Bad finish values.';
  const paint = b.paint;
  if (typeof paint !== 'string' || !/^data:image\/(jpeg|png|webp);base64,[A-Za-z0-9+/=]+$/.test(paint)) return 'Your paint job is missing.';
  if (paint.length > PAINT_MAX) return 'Your paint job is too big to save.';
  return null;
}

export type Shot = { x: number; y: number; t: number };
