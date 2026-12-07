/** The assembled item library (1000+ items) and carry-on library (100+ bags). Server/tools only. */
import { pathBounds } from './shapes';
import type { BagDef, ItemDef, RuleId } from '../types';
import { allBags } from './bags';
import { everydayItems } from './everyday';
import { bladeItems, flammableItems } from './hazards';
import { liquidItems } from './liquids';
import { powerItems } from './power';

export interface Catalog {
  items: ItemDef[];
  byId: Map<string, ItemDef>;
  contraband: Record<RuleId, ItemDef[]>;
  decoys: Record<RuleId, ItemDef[]>;
  fillers: ItemDef[];
  occluders: ItemDef[];
  bags: BagDef[];
}

let cached: Catalog | null = null;

/** Grow an item's declared box to cover every path (plus stroke), keeping it centred on the origin. */
const fitBox = (it: ItemDef): ItemDef => {
  let ex = it.w / 2;
  let ey = it.h / 2;
  for (const l of it.layers) {
    const [x0, y0, x1, y1] = pathBounds(l.d);
    const pad = (l.w ?? 0) / 2;
    ex = Math.max(ex, Math.abs(x0) + pad, Math.abs(x1) + pad);
    ey = Math.max(ey, Math.abs(y0) + pad, Math.abs(y1) + pad);
  }
  return { ...it, w: Math.ceil(ex * 2), h: Math.ceil(ey * 2) };
};

export const catalog = (): Catalog => {
  if (cached) return cached;
  const items = [...liquidItems(), ...bladeItems(), ...flammableItems(), ...powerItems(), ...everydayItems()].map(fitBox);
  const byId = new Map<string, ItemDef>();
  for (const it of items) {
    if (byId.has(it.id)) throw new Error(`duplicate item id ${it.id}`);
    byId.set(it.id, it);
  }
  const rules: RuleId[] = [1, 2, 3, 4];
  const contraband = Object.fromEntries(rules.map((r) => [r, items.filter((i) => i.rule === r)])) as Record<RuleId, ItemDef[]>;
  const decoys = Object.fromEntries(rules.map((r) => [r, items.filter((i) => i.rule === null && i.decoy === r)])) as Record<RuleId, ItemDef[]>;
  const fillers = items.filter((i) => i.rule === null && !i.decoy && !i.occluder);
  const occluders = items.filter((i) => i.rule === null && i.occluder);
  cached = { items, byId, contraband, decoys, fillers, occluders, bags: allBags() };
  return cached;
};
