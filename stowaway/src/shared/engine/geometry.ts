import type { Cell, PackItem } from '../items';

export const GRID = 5;

/** Quarter turns clockwise: 0..3. */
export type Rotation = 0 | 1 | 2 | 3;

/** An item sitting in the case. (row, col) is the top-left of the rotated shape's bounding box. */
export interface Placement {
  itemId: string;
  row: number;
  col: number;
  rot: Rotation;
}

export const isRotation = (n: unknown): n is Rotation => n === 0 || n === 1 || n === 2 || n === 3;
export const nextRot = (r: Rotation): Rotation => ((r + 1) % 4) as Rotation;

/** Rotate a shape clockwise `rot` quarter turns and shift it back to (0,0). */
export const rotateShape = (shape: readonly Cell[], rot: Rotation): Cell[] => {
  let cells: Cell[] = shape.map(([r, c]) => [r, c] as const);
  for (let i = 0; i < rot; i++) cells = cells.map(([r, c]) => [c, -r] as const);
  const minR = Math.min(...cells.map(([r]) => r));
  const minC = Math.min(...cells.map(([, c]) => c));
  return cells
    .map(([r, c]) => [r - minR, c - minC] as const)
    .sort((a, b) => a[0] - b[0] || a[1] - b[1]);
};

export const shapeKey = (cells: readonly Cell[]): string => cells.map(([r, c]) => `${r},${c}`).join(';');

/** Distinct rotations of a shape (e.g. a square has one, a domino two). */
export const uniqueRotations = (shape: readonly Cell[]): Rotation[] => {
  const seen = new Set<string>();
  const out: Rotation[] = [];
  for (const rot of [0, 1, 2, 3] as const) {
    const k = shapeKey(rotateShape(shape, rot));
    if (!seen.has(k)) {
      seen.add(k);
      out.push(rot);
    }
  }
  return out;
};

export const bbox = (cells: readonly Cell[]) => {
  const rows = cells.map(([r]) => r);
  const cols = cells.map(([, c]) => c);
  return {
    minR: Math.min(...rows),
    maxR: Math.max(...rows),
    minC: Math.min(...cols),
    maxC: Math.max(...cols),
    h: Math.max(...rows) - Math.min(...rows) + 1,
    w: Math.max(...cols) - Math.min(...cols) + 1,
  };
};

/** Absolute board cells covered by a placement. */
export const placedCells = (item: PackItem, p: Pick<Placement, 'row' | 'col' | 'rot'>): Cell[] =>
  rotateShape(item.shape, p.rot).map(([r, c]) => [r + p.row, c + p.col] as const);

export const inBounds = ([r, c]: Cell) => r >= 0 && c >= 0 && r < GRID && c < GRID;

/** Board occupancy: grid[r][c] = itemId or null. */
export type Board = (string | null)[][];

export const emptyBoard = (): Board => Array.from({ length: GRID }, () => Array<string | null>(GRID).fill(null));

export interface BoardBuild {
  board: Board;
  cellsById: Map<string, Cell[]>;
  /** Placements that are out of bounds or overlap another item. */
  invalid: string[];
}

export const buildBoard = (items: readonly PackItem[], placements: readonly Placement[]): BoardBuild => {
  const byId = new Map(items.map((i) => [i.id, i]));
  const board = emptyBoard();
  const cellsById = new Map<string, Cell[]>();
  const invalid: string[] = [];
  for (const p of placements) {
    const item = byId.get(p.itemId);
    if (!item || cellsById.has(p.itemId)) {
      invalid.push(p.itemId);
      continue;
    }
    const cells = placedCells(item, p);
    if (!cells.every(inBounds) || cells.some(([r, c]) => board[r]?.[c] != null)) {
      invalid.push(p.itemId);
      continue;
    }
    for (const [r, c] of cells) board[r]![c] = p.itemId;
    cellsById.set(p.itemId, cells);
  }
  return { board, cellsById, invalid };
};

/** Can `item` sit at `p` on `board` (ignoring cells already owned by the item itself)? */
export const fits = (board: Board, item: PackItem, p: Pick<Placement, 'row' | 'col' | 'rot'>): boolean =>
  placedCells(item, p).every(
    (cell) => inBounds(cell) && (board[cell[0]]![cell[1]] == null || board[cell[0]]![cell[1]] === item.id),
  );

const DIRS = [
  [1, 0],
  [-1, 0],
  [0, 1],
  [0, -1],
] as const;

/** Ids of items orthogonally adjacent to `id`. */
export const neighbours = (board: Board, cells: readonly Cell[], id: string): Set<string> => {
  const out = new Set<string>();
  for (const [r, c] of cells)
    for (const [dr, dc] of DIRS) {
      const v = board[r + dr]?.[c + dc];
      if (v && v !== id) out.add(v);
    }
  return out;
};

/**
 * Empty cells that cannot reach the case's outer edge through other empty cells
 * (BFS flood fill seeded from every empty border cell).
 */
export const sealedGaps = (board: Board): Cell[] => {
  const seen = emptyBoard().map((row) => row.map(() => false));
  const queue: Cell[] = [];
  for (let r = 0; r < GRID; r++)
    for (let c = 0; c < GRID; c++)
      if ((r === 0 || c === 0 || r === GRID - 1 || c === GRID - 1) && board[r]![c] == null) {
        seen[r]![c] = true;
        queue.push([r, c]);
      }
  while (queue.length) {
    const [r, c] = queue.shift()!;
    for (const [dr, dc] of DIRS) {
      const nr = r + dr;
      const nc = c + dc;
      if (inBounds([nr, nc]) && !seen[nr]![nc] && board[nr]![nc] == null) {
        seen[nr]![nc] = true;
        queue.push([nr, nc]);
      }
    }
  }
  const out: Cell[] = [];
  for (let r = 0; r < GRID; r++) for (let c = 0; c < GRID; c++) if (board[r]![c] == null && !seen[r]![c]) out.push([r, c]);
  return out;
};
