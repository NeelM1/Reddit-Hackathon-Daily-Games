import type { PackItem } from './items';
import { buildBoard, GRID, type Placement } from './engine/geometry';

const SQUARES: readonly (readonly [string, number, number, number])[] = [
  ['🟥', 200, 80, 70],
  ['🟧', 215, 140, 90],
  ['🟨', 220, 190, 110],
  ['🟩', 140, 175, 130],
  ['🟦', 120, 150, 180],
  ['🟪', 170, 140, 185],
  ['🟫', 160, 115, 85],
  ['⬛', 80, 80, 80],
  ['⬜', 205, 200, 190],
];

const hexRgb = (hex: string): [number, number, number] => {
  const n = parseInt(hex.slice(1), 16);
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
};

/** Nearest emoji square to an item's backing colour. */
export const emojiFor = (hex: string): string => {
  const [r, g, b] = hexRgb(hex);
  let best = SQUARES[0]!;
  let bestD = Infinity;
  for (const sq of SQUARES) {
    const d = (sq[1] - r) ** 2 + (sq[2] - g) ** 2 + (sq[3] - b) ** 2;
    if (d < bestD) {
      bestD = d;
      best = sq;
    }
  }
  return best[0];
};

export const formatTime = (ms: number): string => {
  const s = Math.max(0, Math.round(ms / 1000));
  const h = Math.floor(s / 3600);
  const m = Math.floor((s % 3600) / 60);
  const sec = String(s % 60).padStart(2, '0');
  return h ? `${h}:${String(m).padStart(2, '0')}:${sec}` : `${m}:${sec}`;
};

/** 5×5 emoji picture of a packed case; empty squares are ▫️. */
export const emojiGrid = (items: readonly PackItem[], placements: readonly Placement[]): string[] => {
  const { board } = buildBoard(items, placements);
  const colour = new Map(items.map((i) => [i.id, emojiFor(i.color)]));
  return Array.from({ length: GRID }, (_, r) =>
    Array.from({ length: GRID }, (_, c) => {
      const id = board[r]![c];
      return id ? colour.get(id)! : '▫️';
    }).join(''),
  );
};

export interface ShareInput {
  number: number;
  passed: boolean;
  elapsedMs: number;
  streak: number;
  items: readonly PackItem[];
  placements: readonly Placement[];
}

/** Plain text (for the clipboard). */
export const shareText = (s: ShareInput): string =>
  [
    `Stowaway #${s.number} ${s.passed ? '✅ Packed' : '❌ Not packed'} in ${formatTime(s.elapsedMs)} | 🔥 Streak: ${s.streak}`,
    ...emojiGrid(s.items, s.placements),
  ].join('\n');

/**
 * Reddit markdown. The grid rows sit behind spoiler tags so the layout isn't given away,
 * and two trailing spaces keep each row on its own line without blank gaps.
 */
export const shareMarkdown = (s: ShareInput): string => {
  const [head, ...grid] = shareText(s).split('\n');
  return [`**${head}**`, '', ...grid.map((row) => `>!${row}!<  `), '', '^(tap the grid to reveal my pack)'].join('\n');
};
