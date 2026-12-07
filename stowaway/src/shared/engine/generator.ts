/**
 * Deterministic daily puzzle generator.
 * 1. Seed Mulberry32 from the UTC date.
 * 2. Pick 7–9 distinct items totalling 19–23 cells.
 * 3. Randomized backtracking packs them into the 5×5 case with no sealed-off gaps.
 * 4. Read 5–6 varied rules off that layout (plus "everything goes in"), so the
 *    ground-truth layout satisfies every rule by construction.
 */
import { ITEMS, type PackItem } from '../items';
import {
  evaluate,
  involved,
  makeContext,
  type Constraint,
  type ConstraintType,
  type Edge,
  type EvalContext,
} from './constraints';
import { puzzleNumber, type SlotKey } from './dates';
import {
  bbox,
  emptyBoard,
  fits,
  GRID,
  neighbours,
  placedCells,
  rotateShape,
  sealedGaps,
  uniqueRotations,
  type Board,
  type Placement,
} from './geometry';
import { hashString, mulberry32, randInt, shuffle, type Rng } from './rng';

export interface Puzzle {
  date: SlotKey;
  number: number;
  items: PackItem[];
  constraints: Constraint[];
}

export interface GeneratedPuzzle extends Puzzle {
  solution: Placement[];
  /** Average share of rules a random packing satisfies (lower = harder). */
  looseness: number;
}

const MIN_ITEMS = 7;
const MAX_ITEMS = 9;
const MIN_CELLS = 19;
const MAX_CELLS = 23;

const cellsOf = (i: PackItem) => i.shape.length;
/** L, T, S/Z shapes: anything not a straight bar or a full square. */
const isAwkward = (i: PackItem) => {
  const b = bbox(i.shape);
  return b.w > 1 && b.h > 1 && !(b.w === 2 && b.h === 2 && i.shape.length === 4);
};

/** Choose a varied set of items whose total area lands in the target window. */
const pickItems = (rng: Rng, pool: readonly PackItem[]): PackItem[] | null => {
  for (let attempt = 0; attempt < 400; attempt++) {
    const count = randInt(rng, MIN_ITEMS, MAX_ITEMS);
    const chosen: PackItem[] = [];
    const perCat = new Map<string, number>();
    let longOnes = 0;
    let fourCells = 0;
    for (const item of shuffle(rng, pool)) {
      if (chosen.length === count) break;
      const n = cellsOf(item);
      if ((perCat.get(item.category) ?? 0) >= 2) continue;
      if (chosen.some((c) => c.name === item.name || c.icon === item.icon)) continue;
      const isLong = bbox(item.shape).h >= 4 || bbox(item.shape).w >= 4;
      if (isLong && longOnes >= 1) continue;
      if (n === 4 && fourCells >= 3) continue;
      chosen.push(item);
      perCat.set(item.category, (perCat.get(item.category) ?? 0) + 1);
      if (isLong) longOnes++;
      if (n === 4) fourCells++;
    }
    const total = chosen.reduce((s, i) => s + cellsOf(i), 0);
    if (chosen.length !== count || total < MIN_CELLS || total > MAX_CELLS) continue;
    if (!chosen.some(isAwkward)) continue;
    return chosen;
  }
  return null;
};

interface Candidate {
  row: number;
  col: number;
  rot: Placement['rot'];
}

const allPositions = (item: PackItem): Candidate[] => {
  const out: Candidate[] = [];
  for (const rot of uniqueRotations(item.shape)) {
    const b = bbox(rotateShape(item.shape, rot));
    for (let row = 0; row + b.h <= GRID; row++) for (let col = 0; col + b.w <= GRID; col++) out.push({ row, col, rot });
  }
  return out;
};

/**
 * Quick random scatter (no backtracking, gaps allowed): place items in random order at a random
 * free spot, restarting on a dead end. Used to sample "what a casual packing looks like".
 */
const scatter = (rng: Rng, items: readonly PackItem[], positions: Map<string, Candidate[]>): Placement[] | null => {
  for (let tries = 0; tries < 20; tries++) {
    const board: Board = emptyBoard();
    const out: Placement[] = [];
    for (const item of shuffle(rng, items)) {
      const opts = positions.get(item.id)!;
      const startAt = Math.floor(rng() * opts.length);
      let placed = false;
      for (let k = 0; k < opts.length; k++) {
        const p = opts[(startAt + k) % opts.length]!;
        if (!fits(board, item, p)) continue;
        for (const [r, c] of placedCells(item, p)) board[r]![c] = item.id;
        out.push({ itemId: item.id, ...p });
        placed = true;
        break;
      }
      if (!placed) break;
    }
    if (out.length === items.length) return out;
  }
  return null;
};

/** Randomized backtracking: place items largest-first, accept only layouts with no sealed gaps. */
const pack = (rng: Rng, items: readonly PackItem[], nodeLimit = 30_000): Placement[] | null => {
  const order = [...items].sort((a, b) => cellsOf(b) - cellsOf(a) || (rng() < 0.5 ? -1 : 1));
  const board: Board = emptyBoard();
  const out: Placement[] = [];
  let nodes = 0;
  const rec = (i: number): boolean => {
    if (i === order.length) return sealedGaps(board).length === 0;
    if (++nodes > nodeLimit) return false;
    const item = order[i]!;
    for (const p of shuffle(rng, allPositions(item))) {
      if (!fits(board, item, p)) continue;
      const cells = placedCells(item, p);
      for (const [r, c] of cells) board[r]![c] = item.id;
      out.push({ itemId: item.id, ...p });
      if (rec(i + 1)) return true;
      out.pop();
      for (const [r, c] of cells) board[r]![c] = null;
    }
    return false;
  };
  return rec(0) ? out : null;
};

/** Every rule that the layout satisfies, before choosing a varied handful. */
const candidates = (items: readonly PackItem[], solution: readonly Placement[]): Constraint[] => {
  const ctx = makeContext(items, solution);
  const out: Constraint[] = [{ type: 'NO_SEALED_GAP' }];
  for (const it of items) {
    const cells = ctx.cellsById.get(it.id)!;
    const box = bbox(cells);
    const edges: Edge[] = [];
    if (box.minR === 0) edges.push('top');
    if (box.maxR === GRID - 1) edges.push('bottom');
    if (box.minC === 0) edges.push('left');
    if (box.maxC === GRID - 1) edges.push('right');
    // Only small/medium items reaching one edge make a meaningful edge rule.
    if (edges.length === 1) out.push({ type: 'REACH_EDGE', item: it.id, edge: edges[0]! });
    out.push({ type: 'CORNER', item: it.id });
    const base = bbox(it.shape);
    if (base.w !== base.h) {
      out.push({ type: 'ORIENTATION', item: it.id, dir: box.w > box.h ? 'horizontal' : 'vertical' });
    }
    if (box.maxR <= 2 && box.minR > 0) out.push({ type: 'REGION_ROWS', item: it.id, region: 'top' });
    if (box.minR >= GRID - 3 && box.maxR < GRID - 1) out.push({ type: 'REGION_ROWS', item: it.id, region: 'bottom' });
    const nb = [...neighbours(ctx.board, cells, it.id)];
    if (nb.length <= 1) out.push({ type: 'MAX_TOUCHING', item: it.id, max: nb.length });
    if (nb.length >= 2) {
      const [a, b2] = nb;
      out.push({ type: 'TOUCH_BOTH', item: it.id, a: a!, b: b2! });
    }
    for (const other of items) {
      if (other.id === it.id) continue;
      out.push({ type: 'MUST_TOUCH', item: it.id, other: other.id });
      out.push({ type: 'MUST_NOT_TOUCH', item: it.id, other: other.id });
      out.push({ type: 'ABOVE', item: it.id, other: other.id });
      out.push({ type: 'LEFT_OF', item: it.id, other: other.id });
      out.push({ type: 'SAME_ROW_OR_COL', item: it.id, other: other.id });
    }
  }
  return out.filter((c) => evaluate(c, ctx) === 'satisfied');
};

const TYPE_WEIGHT: Partial<Record<ConstraintType, number>> = {
  CORNER: 3,
  REACH_EDGE: 3,
  TOUCH_BOTH: 3,
  MUST_NOT_TOUCH: 3,
  ABOVE: 2.5,
  LEFT_OF: 2.5,
  MAX_TOUCHING: 2,
  ORIENTATION: 2,
  REGION_ROWS: 1.5,
  SAME_ROW_OR_COL: 1.5,
  MUST_TOUCH: 1.5,
  NO_SEALED_GAP: 1,
};

const pairKey = (c: Constraint): string | null => {
  const ids = involved(c);
  return ids.length === 2 ? [...ids].sort().join('|') : null;
};

/** Pairs of ids a TOUCH_BOTH rule already ties together. */
const touchPairs = (c: Constraint): string[] =>
  c.type === 'TOUCH_BOTH' ? [[c.item, c.a].sort().join('|'), [c.item, c.b].sort().join('|')] : [];

/** Weighted pick of 5–6 rules: distinct types, no repeated pair, no item named in more than two rules. */
const chooseRules = (rng: Rng, pool: Constraint[]): Constraint[] => {
  const want = randInt(rng, 5, 6);
  const chosen: Constraint[] = [];
  const usedTypes = new Set<ConstraintType>();
  const usedPairs = new Set<string>();
  const mentions = new Map<string, number>();
  const remaining = shuffle(rng, pool);
  while (chosen.length < want && remaining.length) {
    const ok = remaining.filter((c) => {
      if (usedTypes.has(c.type)) return false;
      if (!involved(c).every((id) => (mentions.get(id) ?? 0) < 2)) return false;
      const pk = pairKey(c);
      if (pk && usedPairs.has(pk)) return false;
      return !touchPairs(c).some((k) => usedPairs.has(k));
    });
    if (!ok.length) break;
    const total = ok.reduce((s, c) => s + (TYPE_WEIGHT[c.type] ?? 1), 0);
    let roll = rng() * total;
    let pickC = ok[0]!;
    for (const c of ok) {
      roll -= TYPE_WEIGHT[c.type] ?? 1;
      if (roll <= 0) {
        pickC = c;
        break;
      }
    }
    chosen.push(pickC);
    usedTypes.add(pickC.type);
    const pk = pairKey(pickC);
    if (pk) usedPairs.add(pk);
    for (const k of touchPairs(pickC)) usedPairs.add(k);
    for (const id of involved(pickC)) mentions.set(id, (mentions.get(id) ?? 0) + 1);
    remaining.splice(remaining.indexOf(pickC), 1);
  }
  return chosen;
};

/**
 * Difficulty: the average share of rules a random packing (gaps allowed) already satisfies.
 * Lower means the rules actually make the player think.
 */
const looseness = (rules: readonly Constraint[], samples: readonly EvalContext[]) => {
  let hits = 0;
  for (const ctx of samples) for (const c of rules) if (evaluate(c, ctx) === 'satisfied') hits++;
  return samples.length ? hits / (samples.length * rules.length) : 1;
};

const SAMPLE_LAYOUTS = 160;
const RULE_TRIES = 18;

export const generatePuzzle = (date: SlotKey, pool: readonly PackItem[] = ITEMS): GeneratedPuzzle => {
  const rng = mulberry32(hashString(`stowaway:${date}`));
  for (let attempt = 0; attempt < 200; attempt++) {
    const items = pickItems(rng, pool);
    if (!items) continue;
    const solution = pack(rng, items);
    if (!solution) continue;
    const rulePool = candidates(items, solution);
    const positions = new Map(items.map((i) => [i.id, allPositions(i)]));
    const samples: EvalContext[] = [];
    for (let k = 0; k < SAMPLE_LAYOUTS; k++) {
      const layout = scatter(rng, items, positions);
      if (layout) samples.push(makeContext(items, layout));
    }
    let rules: Constraint[] = [];
    let best = Infinity;
    for (let k = 0; k < RULE_TRIES; k++) {
      const set = chooseRules(rng, rulePool);
      if (set.length < 5) continue;
      const score = looseness(set, samples);
      if (score < best) {
        best = score;
        rules = set;
      }
    }
    if (rules.length < 5) continue;
    // Reading order: tray shows items as listed; keep it stable but shuffled.
    return {
      date,
      number: puzzleNumber(date),
      items: shuffle(rng, items),
      constraints: [{ type: 'ALL_PLACED' }, ...rules],
      solution,
      looseness: best,
    };
  }
  throw new Error(`could not generate a puzzle for ${date}`);
};

/** The puzzle without its answer, safe to send to a player before they pack. */
export const publicPuzzle = ({ solution: _s, looseness: _l, ...p }: GeneratedPuzzle): Puzzle => p;
