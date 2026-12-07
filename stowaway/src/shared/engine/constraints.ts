/**
 * The rulebook. Pure functions shared by the client (live checklist feedback) and the
 * server (authoritative PACK verification), so both always agree.
 */
import type { Cell, PackItem } from '../items';
import { bbox, buildBoard, GRID, neighbours, sealedGaps, type Board, type Placement } from './geometry';

export type Edge = 'top' | 'bottom' | 'left' | 'right';

export type Constraint =
  | { type: 'ALL_PLACED' }
  | { type: 'NO_SEALED_GAP' }
  | { type: 'REACH_EDGE'; item: string; edge: Edge }
  | { type: 'TOUCH_BOTH'; item: string; a: string; b: string }
  | { type: 'MUST_TOUCH'; item: string; other: string }
  | { type: 'MUST_NOT_TOUCH'; item: string; other: string }
  | { type: 'ABOVE'; item: string; other: string }
  | { type: 'LEFT_OF'; item: string; other: string }
  | { type: 'ORIENTATION'; item: string; dir: 'horizontal' | 'vertical' }
  | { type: 'REGION_ROWS'; item: string; region: 'top' | 'bottom' }
  | { type: 'CORNER'; item: string }
  | { type: 'SAME_ROW_OR_COL'; item: string; other: string }
  | { type: 'MAX_TOUCHING'; item: string; max: number };

export type ConstraintType = Constraint['type'];

export const CONSTRAINT_TYPES: readonly ConstraintType[] = [
  'ALL_PLACED',
  'NO_SEALED_GAP',
  'REACH_EDGE',
  'TOUCH_BOTH',
  'MUST_TOUCH',
  'MUST_NOT_TOUCH',
  'ABOVE',
  'LEFT_OF',
  'ORIENTATION',
  'REGION_ROWS',
  'CORNER',
  'SAME_ROW_OR_COL',
  'MAX_TOUCHING',
];

/** satisfied: holds right now · violated: broken right now · pending: needs more items placed. */
export type RuleStatus = 'satisfied' | 'violated' | 'pending';

/** Item ids a constraint talks about. */
export const involved = (c: Constraint): string[] => {
  switch (c.type) {
    case 'ALL_PLACED':
    case 'NO_SEALED_GAP':
      return [];
    case 'REACH_EDGE':
    case 'ORIENTATION':
    case 'REGION_ROWS':
    case 'CORNER':
    case 'MAX_TOUCHING':
      return [c.item];
    case 'TOUCH_BOTH':
      return [c.item, c.a, c.b];
    default:
      return [c.item, c.other];
  }
};

const rowsOf = (cells: readonly Cell[]) => new Set(cells.map(([r]) => r));
const colsOf = (cells: readonly Cell[]) => new Set(cells.map(([, c]) => c));
const intersects = (a: Set<number>, b: Set<number>) => [...a].some((x) => b.has(x));

export interface EvalContext {
  items: readonly PackItem[];
  board: Board;
  cellsById: Map<string, Cell[]>;
  invalid: string[];
}

export const makeContext = (items: readonly PackItem[], placements: readonly Placement[]): EvalContext => ({
  items,
  ...buildBoard(items, placements),
});

const touches = (ctx: EvalContext, a: string, b: string) =>
  neighbours(ctx.board, ctx.cellsById.get(a)!, a).has(b);

const bool = (ok: boolean): RuleStatus => (ok ? 'satisfied' : 'violated');

/** Status of one rule on a (possibly partial) board. */
export const evaluate = (c: Constraint, ctx: EvalContext): RuleStatus => {
  if (c.type === 'ALL_PLACED') {
    const all = ctx.items.every((i) => ctx.cellsById.has(i.id)) && ctx.invalid.length === 0;
    return all ? 'satisfied' : 'pending';
  }
  if (c.type === 'NO_SEALED_GAP') return bool(sealedGaps(ctx.board).length === 0);
  if (!involved(c).every((id) => ctx.cellsById.has(id))) return 'pending';
  const cells = ctx.cellsById.get(c.item)!;
  switch (c.type) {
    case 'REACH_EDGE':
      return bool(
        cells.some(([r, col]) =>
          c.edge === 'top' ? r === 0 : c.edge === 'bottom' ? r === GRID - 1 : c.edge === 'left' ? col === 0 : col === GRID - 1,
        ),
      );
    case 'TOUCH_BOTH':
      return bool(touches(ctx, c.item, c.a) && touches(ctx, c.item, c.b));
    case 'MUST_TOUCH':
      return bool(touches(ctx, c.item, c.other));
    case 'MUST_NOT_TOUCH':
      return bool(!touches(ctx, c.item, c.other));
    case 'ABOVE': {
      const other = ctx.cellsById.get(c.other)!;
      return bool(bbox(cells).maxR < bbox(other).minR);
    }
    case 'LEFT_OF': {
      const other = ctx.cellsById.get(c.other)!;
      return bool(bbox(cells).maxC < bbox(other).minC);
    }
    case 'ORIENTATION': {
      const b = bbox(cells);
      return bool(c.dir === 'horizontal' ? b.w > b.h : b.h > b.w);
    }
    case 'REGION_ROWS':
      return bool(cells.every(([r]) => (c.region === 'top' ? r <= 2 : r >= GRID - 3)));
    case 'CORNER':
      return bool(cells.some(([r, col]) => (r === 0 || r === GRID - 1) && (col === 0 || col === GRID - 1)));
    case 'SAME_ROW_OR_COL': {
      const other = ctx.cellsById.get(c.other)!;
      return bool(intersects(rowsOf(cells), rowsOf(other)) || intersects(colsOf(cells), colsOf(other)));
    }
    case 'MAX_TOUCHING':
      // Placing more items can only add neighbours, so "too many" is already final.
      return bool(neighbours(ctx.board, cells, c.item).size <= c.max);
  }
};

export interface PackResult {
  passed: boolean;
  /** Per-rule status, aligned with the puzzle's constraint list. */
  results: RuleStatus[];
}

/** Full verification of a finished pack. Anything not satisfied counts as a failure. */
export const verifyPack = (
  items: readonly PackItem[],
  constraints: readonly Constraint[],
  placements: readonly Placement[],
): PackResult => {
  const ctx = makeContext(items, placements);
  const results = constraints.map((c) => {
    const s = evaluate(c, ctx);
    return s === 'pending' ? 'violated' : s;
  });
  return { passed: results.every((r) => r === 'satisfied') && ctx.invalid.length === 0, results };
};

/* ───────── wording ───────── */

/** A run of rule text; `b` marks the key term to bold. */
export interface Seg {
  t: string;
  b?: true;
}

export interface RuleText {
  rule: Seg[];
  fail: Seg[];
  help: string;
}

const t = (s: string): Seg => ({ t: s });
const b = (s: string): Seg => ({ t: s, b: true });

export const describe = (c: Constraint, items: readonly PackItem[]): RuleText => {
  const name = (id: string) => `the ${(items.find((i) => i.id === id)?.name ?? id).toLowerCase()}`;
  const cap = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);
  switch (c.type) {
    case 'ALL_PLACED':
      return {
        rule: [t('Everything goes in the case.')],
        fail: [t('Not everything made it '), b('into the case'), t('.')],
        help: 'Every item in the tray has to be packed. Nothing can hang over the edge or overlap.',
      };
    case 'NO_SEALED_GAP':
      return {
        rule: [t('No '), b('sealed-off gaps'), t('.')],
        fail: [t('An empty space was '), b('sealed off'), t('.')],
        help: 'Every empty square must connect, through other empty squares (no diagonals), to the outside edge of the case.',
      };
    case 'REACH_EDGE':
      return {
        rule: [t(`${cap(name(c.item))} must reach the `), b(`${c.edge} edge`), t('.')],
        fail: [t(`${cap(name(c.item))} didn't reach the `), b(`${c.edge} edge`), t('.')],
        help: `At least one square of ${name(c.item)} has to sit in the ${c.edge}most ${c.edge === 'top' || c.edge === 'bottom' ? 'row' : 'column'}.`,
      };
    case 'TOUCH_BOTH':
      return {
        rule: [t(`${cap(name(c.item))} must touch `), b('both'), t(` ${name(c.a)} `), b('and'), t(` ${name(c.b)}.`)],
        fail: [t(`${cap(name(c.item))} wasn't touching `), b('both'), t(` ${name(c.a)} and ${name(c.b)}.`)],
        help: 'Touching means sharing a side. Corners touching diagonally do not count.',
      };
    case 'MUST_TOUCH':
      return {
        rule: [t(`${cap(name(c.item))} must `), b('touch'), t(` ${name(c.other)}.`)],
        fail: [t(`${cap(name(c.item))} wasn't `), b('touching'), t(` ${name(c.other)}.`)],
        help: 'Touching means sharing a side. Corners touching diagonally do not count.',
      };
    case 'MUST_NOT_TOUCH':
      return {
        rule: [t(`${cap(name(c.item))} must `), b('not touch'), t(` ${name(c.other)}.`)],
        fail: [t(`${cap(name(c.item))} was `), b('touching'), t(` ${name(c.other)}.`)],
        help: 'They may meet corner to corner, but must not share a side.',
      };
    case 'ABOVE':
      return {
        rule: [t(`${cap(name(c.item))} must sit `), b('above'), t(` ${name(c.other)}.`)],
        fail: [t(`${cap(name(c.item))} wasn't fully `), b('above'), t(` ${name(c.other)}.`)],
        help: `Every square of ${name(c.item)} must be in a higher row than every square of ${name(c.other)}.`,
      };
    case 'LEFT_OF':
      return {
        rule: [t(`${cap(name(c.item))} must stay to the `), b('left'), t(` of ${name(c.other)}.`)],
        fail: [t(`${cap(name(c.item))} wasn't fully to the `), b('left'), t(` of ${name(c.other)}.`)],
        help: `Every square of ${name(c.item)} must be in a column further left than every square of ${name(c.other)}.`,
      };
    case 'ORIENTATION':
      return {
        rule: [t(`${cap(name(c.item))} must lie `), b(c.dir), t('.')],
        fail: [t(`${cap(name(c.item))} wasn't lying `), b(c.dir), t('.')],
        help:
          c.dir === 'horizontal'
            ? `${cap(name(c.item))} has to be wider than it is tall.`
            : `${cap(name(c.item))} has to be taller than it is wide.`,
      };
    case 'REGION_ROWS':
      return {
        rule: [t(`${cap(name(c.item))} must stay in the `), b(`${c.region} three rows`), t('.')],
        fail: [t(`${cap(name(c.item))} strayed out of the `), b(`${c.region} three rows`), t('.')],
        help: `No square of ${name(c.item)} may be in the ${c.region === 'top' ? 'bottom two' : 'top two'} rows.`,
      };
    case 'CORNER':
      return {
        rule: [t(`${cap(name(c.item))} must sit in a `), b('corner'), t('.')],
        fail: [t(`${cap(name(c.item))} wasn't in a `), b('corner'), t('.')],
        help: `One square of ${name(c.item)} must fill one of the four corner squares of the case.`,
      };
    case 'SAME_ROW_OR_COL':
      return {
        rule: [t(`${cap(name(c.item))} must share a `), b('row or column'), t(` with ${name(c.other)}.`)],
        fail: [t(`${cap(name(c.item))} didn't share a `), b('row or column'), t(` with ${name(c.other)}.`)],
        help: 'They only need one row or one column in common. They do not need to touch.',
      };
    case 'MAX_TOUCHING':
      return {
        rule:
          c.max === 0
            ? [b('Nothing'), t(` may touch ${name(c.item)}.`)]
            : [b(`At most ${c.max}`), t(` item${c.max === 1 ? '' : 's'} may touch ${name(c.item)}.`)],
        fail: [b('Too many'), t(` items were touching ${name(c.item)}.`)],
        help: `Count the different items sharing a side with ${name(c.item)}. Diagonal contact does not count.`,
      };
  }
};

export const plainText = (segs: readonly Seg[]) => segs.map((s) => s.t).join('');
