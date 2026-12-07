/** Player-facing rulebook (safe to ship to the client: no per-item verdicts). */
import type { RuleId } from './types';

export interface RuleText {
  id: RuleId;
  title: string;
  limit: string;
  examples: string;
  decoys: string;
  tip: string;
}

export const RULES: readonly RuleText[] = [
  {
    id: 1,
    title: 'Liquids & gels',
    limit: 'Containers over 100 ml (3.4 oz) that hold any liquid, gel or paste.',
    examples: 'Full shampoo, water bottles, jam jars, perfume, wine, snow globes.',
    decoys: 'Travel bottles ≤ 100 ml. Empty bottles: an empty steel flask is a blue shell with no orange core.',
    tip: 'ORGANIC isolates liquids. In INVERT + GRID, each container shows its 100 ml mark — liquid above the mark means the bottle is too big.',
  },
  {
    id: 2,
    title: 'Blades & sharp metal',
    limit: 'Metal blades longer than 6 cm (2.4 in): knives, box cutters, scissors, letter openers.',
    examples: 'Pocket knives, chef knives, big scissors, straight razors.',
    decoys: 'Plastic folding combs (no metal!), nail clippers, keys, blunt nail files, cartridge razors.',
    tip: 'METAL shows what is really steel. Drag the measuring tape in INVERT + GRID to size the blade.',
  },
  {
    id: 3,
    title: 'Flammables & aerosols',
    limit: 'Pressurized aerosols over 100 ml, spray paint, lighter fluid, fuel, gas canisters, torch lighters, fireworks, flares, strike-anywhere matches.',
    examples: 'Big hairspray cans, camp gas, sparklers, roman candles.',
    decoys: 'One disposable lighter, a book of safety matches, travel-size aerosols, purged empty fuel bottles.',
    tip: 'Aerosols are blue cans with a dome, a valve and a thin orange propellant core.',
  },
  {
    id: 4,
    title: 'Loose batteries & tools',
    limit: 'Loose or uninstalled lithium packs with 8+ cells (over 100 Wh), any swollen/damaged battery, tools longer than 17 cm (7 in), power tools.',
    examples: 'Bare 18650 cell bricks, removed laptop batteries, hammers, big wrenches, crowbars, drills.',
    decoys: 'Laptops, phones and cameras (battery installed), small power banks, short screwdrivers, tape measures.',
    tip: 'Count the cylinders in METAL. Measure tools against the grid.',
  },
];

export const STATUS_EMOJI = { perfect: '🟩', warning: '🟨', breach: '🟥' } as const;
export const STATUS_POINTS = { perfect: 20, warning: 10, breach: 0 } as const;
