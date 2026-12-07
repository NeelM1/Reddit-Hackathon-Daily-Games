/**
 * Independent constraint solver. It never looks at the generator's layout: it searches for
 * any packing that satisfies the published rules. Used to prove puzzles are solvable.
 */
import type { PackItem } from '../items';
import { evaluate, involved, makeContext, verifyPack, type Constraint } from './constraints';
import { bbox, emptyBoard, fits, GRID, placedCells, rotateShape, uniqueRotations, type Placement } from './geometry';

export interface SolveResult {
  solution: Placement[] | null;
  nodes: number;
}

export const solve = (items: readonly PackItem[], constraints: readonly Constraint[], nodeLimit = 2_000_000): SolveResult => {
  // Most-constrained items first, then biggest.
  const weight = (i: PackItem) => constraints.filter((c) => involved(c).includes(i.id)).length;
  const order = [...items].sort((a, b) => weight(b) - weight(a) || b.shape.length - a.shape.length);
  const positions = order.map((item) =>
    uniqueRotations(item.shape).flatMap((rot) => {
      const b = bbox(rotateShape(item.shape, rot));
      const out: Omit<Placement, 'itemId'>[] = [];
      for (let row = 0; row + b.h <= GRID; row++) for (let col = 0; col + b.w <= GRID; col++) out.push({ row, col, rot });
      return out;
    }),
  );
  // Rules that become final once their items are down (everything except the gap rule).
  const prunable = constraints.filter((c) => c.type !== 'ALL_PLACED' && c.type !== 'NO_SEALED_GAP');
  const board = emptyBoard();
  const placed: Placement[] = [];
  let nodes = 0;

  const rec = (i: number): boolean => {
    if (++nodes > nodeLimit) return false;
    if (i === order.length) return verifyPack(items, constraints, placed).passed;
    const item = order[i]!;
    for (const p of positions[i]!) {
      if (!fits(board, item, p)) continue;
      const cells = placedCells(item, p);
      for (const [r, c] of cells) board[r]![c] = item.id;
      placed.push({ itemId: item.id, ...p });
      const ctx = makeContext(items, placed);
      const dead = prunable.some((c) => involved(c).includes(item.id) && evaluate(c, ctx) === 'violated');
      if (!dead && rec(i + 1)) return true;
      placed.pop();
      for (const [r, c] of cells) board[r]![c] = null;
    }
    return false;
  };

  return { solution: rec(0) ? [...placed] : null, nodes };
};
