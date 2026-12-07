/**
 * Autopilot driver used by the local harness to produce real ghost runs through the actual
 * physics. Pure-pursuit steering on the centerline with digital (keyboard-like) inputs, a
 * curvature-based speed target, and the handbrake for hairpins.
 */
import type { DayKey } from '../date';
import type { ChassisId } from '../livery';
import { RunSession, type RunResult } from './session';
import { PHYSICS_DT } from '../tuning';

export type BotStyle = { aggression: number; lookahead: number; wobble: number; seed: number };

export const runBot = (day: DayKey, chassis: ChassisId, style: BotStyle): RunResult | null => {
  const session = new RunSession(day, chassis);
  const t = session.track;
  let result: RunResult | null = null;
  session.onFinish((r) => {
    result = r;
  });
  let rng = style.seed >>> 0;
  const rand = () => {
    rng = (rng * 1664525 + 1013904223) >>> 0;
    return rng / 4294967296;
  };
  const input = session.input;
  input.up = true;
  for (let step = 0; step < 60 * 90 && !result; step++) {
    const c = session.car;
    const speed = Math.hypot(c.vx, c.vz);
    const ahead = Math.min(t.count - 1, Math.max(0, Math.round(c.s + style.lookahead + speed * 0.35)));
    const tx = (t.x[ahead] ?? 0) + Math.sin(step * 0.013 + style.seed) * style.wobble;
    const tz = t.z[ahead] ?? 0;
    const want = Math.atan2(tx - c.x, tz - c.z);
    let err = want - c.yaw;
    while (err > Math.PI) err -= Math.PI * 2;
    while (err < -Math.PI) err += Math.PI * 2;
    input.left = err > 0.04;
    input.right = err < -0.04;

    // speed target from the sharpest curvature in the next stretch
    let k = 0;
    for (let i = Math.round(c.s); i < Math.min(t.count, Math.round(c.s) + 30 + speed); i++) k = Math.max(k, Math.abs(t.curvature[i] ?? 0));
    const vTarget = Math.min(44, Math.sqrt((12 + style.aggression * 4) / Math.max(1e-3, k)));
    input.up = speed < vTarget;
    input.down = speed > vTarget + 4;
    input.brake = k > 0.055 && speed > 13 && Math.abs(err) > 0.12 && rand() < 0.9;
    session.advance(PHYSICS_DT);
  }
  return result;
};

export type BotAttempt =
  | { finished: true; result: RunResult }
  | { finished: false; ghost: string };

/**
 * One bot attempt that may give up early (restart after `quitAfter` seconds) or wander off and
 * get stuck: like a real player grinding. Finished attempts return the full result.
 */
export const runBotAttempt = (day: DayKey, chassis: ChassisId, style: BotStyle, quitAfter: number | null): BotAttempt | null => {
  const session = new RunSession(day, chassis);
  const t = session.track;
  let result: RunResult | null = null;
  session.onFinish((r) => {
    result = r;
  });
  const input = session.input;
  input.up = true;
  const limit = Math.min(60 * 90, quitAfter === null ? 60 * 90 : Math.round(quitAfter * 60));
  for (let step = 0; step < limit && !result; step++) {
    const c = session.car;
    const speed = Math.hypot(c.vx, c.vz);
    const ahead = Math.min(t.count - 1, Math.max(0, Math.round(c.s + style.lookahead + speed * 0.35)));
    const tx = (t.x[ahead] ?? 0) + Math.sin(step * 0.013 + style.seed) * style.wobble;
    const tz = t.z[ahead] ?? 0;
    let err = Math.atan2(tx - c.x, tz - c.z) - c.yaw;
    while (err > Math.PI) err -= Math.PI * 2;
    while (err < -Math.PI) err += Math.PI * 2;
    input.left = err > 0.04;
    input.right = err < -0.04;
    let k = 0;
    for (let i = Math.round(c.s); i < Math.min(t.count, Math.round(c.s) + 30 + speed); i++) k = Math.max(k, Math.abs(t.curvature[i] ?? 0));
    const vTarget = Math.min(44, Math.sqrt((12 + style.aggression * 6) / Math.max(1e-3, k)));
    input.up = speed < vTarget;
    input.down = speed > vTarget + 4;
    input.brake = k > 0.055 && speed > 13 && Math.abs(err) > 0.12;
    session.advance(PHYSICS_DT);
  }
  if (result) return { finished: true, result };
  const ghost = session.abandonedGhost(3000);
  return ghost ? { finished: false, ghost } : null;
};
