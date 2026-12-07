import { poseAt, ROAD_HALF, type Track } from './track';

/**
 * Free roam means checkpoints can't be "distance along the road" (you could cut across), so
 * the two checkpoints and the finish are gates: lines across the road that must be driven
 * through, in order, in the direction of travel. Anything between gates is fair game.
 */
export type Gate = { x: number; z: number; fx: number; fz: number; rx: number; rz: number; halfWidth: number };

/** Half-width of a gate: the arch opening plus a little forgiveness. */
export const GATE_HALF_WIDTH = ROAD_HALF + 2.6;

export const trackGates = (track: Track): [Gate, Gate, Gate] => {
  const make = (s: number): Gate => {
    const p = poseAt(track, s);
    return { x: p.x, z: p.z, fx: Math.sin(p.heading), fz: Math.cos(p.heading), rx: -Math.cos(p.heading), rz: Math.sin(p.heading), halfWidth: GATE_HALF_WIDTH };
  };
  return [make(track.splitS[0]), make(track.splitS[1]), make(track.finishS)];
};

/**
 * If the move (x0,z0)→(x1,z1) passes forward through the gate, returns the fraction of the
 * move at which it crossed; otherwise null.
 */
export const gateCrossing = (g: Gate, x0: number, z0: number, x1: number, z1: number): number | null => {
  const a = (x0 - g.x) * g.fx + (z0 - g.z) * g.fz;
  const b = (x1 - g.x) * g.fx + (z1 - g.z) * g.fz;
  if (!(a < 0 && b >= 0)) return null;
  const t = a / (a - b);
  const cx = x0 + (x1 - x0) * t;
  const cz = z0 + (z1 - z0) * t;
  const lateral = (cx - g.x) * g.rx + (cz - g.z) * g.rz;
  return Math.abs(lateral) <= g.halfWidth ? t : null;
};
