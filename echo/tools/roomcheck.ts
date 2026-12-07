import { clearance, FIGURE_R, isFloor, lineOfSight, ROOM, type Pt, type RoomShape, type Seg } from '../src/shared/geometry';

export const rng = (seed: number) => {
  let s = seed >>> 0 || 1;
  return () => {
    s = (s + 0x6d2b79f5) >>> 0;
    let t = s;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
};

export const floorSamples = (shape: RoomShape, step = 20): Pt[] => {
  const out: Pt[] = [];
  for (let y = step / 2; y < ROOM; y += step) for (let x = step / 2; x < ROOM; x += step) if (isFloor(shape, x, y, 6)) out.push({ x, y });
  return out;
};

/** Where a first-time player taps: the centre, or the nearest open floor to it. */
export const naiveSpot = (shape: RoomShape): Pt => {
  if (isFloor(shape, 300, 300, 6)) return { x: 300, y: 300 };
  let best = { x: 300, y: 300 };
  let bd = Infinity;
  for (let y = 100; y <= 500; y += 4) {
    for (let x = 100; x <= 500; x += 4) {
      if (clearance(shape, x, y) < 6) continue;
      const d = Math.hypot(x - 300, y - 300);
      if (d < bd) {
        bd = d;
        best = { x, y };
      }
    }
  }
  return best;
};

/** No line of sight from `from` to the target centre or any of 16 points on its rim. */
export const hiddenFromNaive = (shape: RoomShape, segs: Seg[], from: Pt, t: Pt): boolean => {
  if (lineOfSight(shape, segs, from, t)) return false;
  for (let k = 0; k < 16; k++) {
    const a = (k / 16) * Math.PI * 2;
    if (lineOfSight(shape, segs, from, { x: t.x + Math.cos(a) * (FIGURE_R + 1), y: t.y + Math.sin(a) * (FIGURE_R + 1) })) return false;
  }
  return true;
};
