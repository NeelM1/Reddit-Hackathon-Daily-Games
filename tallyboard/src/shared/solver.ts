/**
 * Exhaustive numbers-round solver.
 *
 * Subset dynamic programming: for every subset of the six tiles we keep the set of positive
 * integers that can be built using exactly those tiles (each once), plus one derivation per
 * value. A subset's values come from splitting it into two disjoint halves and combining one
 * value from each with + − × ÷ (subtraction must stay positive, division must be exact).
 * Because a value reached with fewer tiles is always found on a smaller subset, the smallest
 * subset that hits a target is also the shortest working (tiles − 1 steps).
 */
export type Op = '+' | '-' | '×' | '÷';
export const OPS: readonly Op[] = ['+', '-', '×', '÷'];

export interface Step {
  a: number;
  op: Op;
  b: number;
  r: number;
}

/** Apply an operation the way the rules allow, or null if it is not allowed. */
export const applyOp = (a: number, op: Op, b: number): number | null => {
  switch (op) {
    case '+':
      return a + b;
    case '×':
      return a * b;
    case '-':
      return a - b > 0 ? a - b : null;
    case '÷':
      return b !== 0 && a % b === 0 ? a / b : null;
  }
};

type Deriv = { sa: number; va: number; op: Op; sb: number; vb: number } | null;

export interface Reach {
  tiles: number[];
  /** sets[mask] = value → how it was made (null for a bare tile). */
  sets: Map<number, Deriv>[];
}

const popcount = (m: number) => {
  let c = 0;
  for (; m; m &= m - 1) c++;
  return c;
};

export const solve = (tiles: readonly number[]): Reach => {
  const n = tiles.length;
  const full = (1 << n) - 1;
  const sets: Map<number, Deriv>[] = Array.from({ length: full + 1 }, () => new Map());
  const masks = Array.from({ length: full }, (_, i) => i + 1).sort((x, y) => popcount(x) - popcount(y));
  for (const mask of masks) {
    const out = sets[mask]!;
    if (popcount(mask) === 1) {
      out.set(tiles[31 - Math.clz32(mask)]!, null);
      continue;
    }
    // every unordered split {sub, rest} once
    for (let sub = (mask - 1) & mask; sub > 0; sub = (sub - 1) & mask) {
      const rest = mask ^ sub;
      if (sub > rest) continue;
      const A = sets[sub]!;
      const B = sets[rest]!;
      for (const x of A.keys()) {
        for (const y of B.keys()) {
          const add = (v: number, op: Op, sa: number, va: number, sb: number, vb: number) => {
            if (v > 0 && Number.isSafeInteger(v) && !out.has(v)) out.set(v, { sa, va, op, sb, vb });
          };
          add(x + y, '+', sub, x, rest, y);
          add(x * y, '×', sub, x, rest, y);
          if (x > y) add(x - y, '-', sub, x, rest, y);
          else if (y > x) add(y - x, '-', rest, y, sub, x);
          if (y > 1 && x % y === 0) add(x / y, '÷', sub, x, rest, y);
          if (x > 1 && y % x === 0) add(y / x, '÷', rest, y, sub, x);
        }
      }
    }
  }
  return { tiles: [...tiles], sets };
};

/** Smallest subset that makes `target`, or null if no subset can. */
export const bestMask = (reach: Reach, target: number): number | null => {
  let best: number | null = null;
  for (let m = 1; m < reach.sets.length; m++) {
    if (reach.sets[m]!.has(target) && (best === null || popcount(m) < popcount(best))) best = m;
  }
  return best;
};

/** Tiles needed for the shortest working, or Infinity if unreachable. */
export const minTiles = (reach: Reach, target: number): number => {
  const m = bestMask(reach, target);
  return m === null ? Infinity : popcount(m);
};

/** How many different subsets of tiles can reach `target` (a rough "how many ways"). */
export const waysCount = (reach: Reach, target: number): number => {
  let c = 0;
  for (let m = 1; m < reach.sets.length; m++) if (reach.sets[m]!.has(target)) c++;
  return c;
};

const steps = (reach: Reach, mask: number, v: number, out: Step[]) => {
  const d = reach.sets[mask]!.get(v);
  if (!d) return;
  steps(reach, d.sa, d.va, out);
  steps(reach, d.sb, d.vb, out);
  const swap = (d.op === '+' || d.op === '×') && d.vb > d.va;
  out.push(swap ? { a: d.vb, op: d.op, b: d.va, r: v } : { a: d.va, op: d.op, b: d.vb, r: v });
};

/** Shortest working for `target`, as steps in the order you'd write them. */
export const workingFor = (reach: Reach, target: number): Step[] | null => {
  const m = bestMask(reach, target);
  if (m === null) return null;
  const out: Step[] = [];
  steps(reach, m, target, out);
  return out;
};

/** Closest reachable value to target (ties go to the lower value). */
export const closest = (reach: Reach, target: number): number => {
  let best = reach.tiles[0] ?? 0;
  for (const s of reach.sets) for (const v of s.keys()) if (Math.abs(v - target) < Math.abs(best - target)) best = v;
  return best;
};
