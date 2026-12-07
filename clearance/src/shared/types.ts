/**
 * Core data model shared by server, client and tools.
 * All geometry is in millimetres. Items are drawn centred on (0,0); the tray is 600 × 375 mm (16:10).
 */

export type Material = 'organic' | 'inorganic' | 'metal';

/** One drawable sub-part of an item, tagged by the material the dual-energy scanner sees. */
export interface Layer {
  /** Material class: orange organic, green inorganic, blue metal. */
  m: Material;
  /** SVG path data in item-local millimetres. */
  d: string;
  /** X-ray density 0..1 (how strongly the part attenuates the beam). */
  a: number;
  /** When set, the path is a stroke of this width (mm) instead of a fill. */
  w?: number;
  /** Fill colour in the physical (search) view; null = hidden inside the item. */
  p: string | null;
}

/** A 100 ml calibration mark across a liquid container (item-local). */
export interface Gauge {
  x1: number;
  x2: number;
  y: number;
}

export interface Fact {
  k: string;
  v: string;
}

export type RuleId = 1 | 2 | 3 | 4;

export type Category =
  | 'liquid'
  | 'aerosol'
  | 'flammable'
  | 'blade'
  | 'battery'
  | 'electronics'
  | 'tool'
  | 'clothing'
  | 'footwear'
  | 'reading'
  | 'food'
  | 'toiletry'
  | 'misc';

/** Canonical (server-side) item definition. `rule`/`reason` never leave the server before grading. */
export interface ItemDef {
  id: string;
  name: string;
  cat: Category;
  w: number;
  h: number;
  layers: Layer[];
  facts: Fact[];
  gauge?: Gauge;
  /** The rule it breaks, or null when it is allowed. */
  rule: RuleId | null;
  reason: string | null;
  /** A legal item that looks like contraband of this rule (used to build tricky trays). */
  decoy?: RuleId;
  /** Items that make good "lids" over others in the scan (laptops, tablets, books). */
  occluder?: boolean;
}

export type BagKind =
  | 'hardshell'
  | 'softside'
  | 'backpack'
  | 'duffel'
  | 'briefcase'
  | 'messenger'
  | 'tote'
  | 'camera'
  | 'sleeve'
  | 'handbag'
  | 'toiletry'
  | 'bin';

export interface BagDef {
  id: string;
  name: string;
  kind: BagKind;
  w: number;
  h: number;
  layers: Layer[];
  /** Packing area, bag-local (centred) coordinates. */
  inner: { x: number; y: number; w: number; h: number };
}

/** An item as placed in a tray. */
export interface Placement {
  x: number;
  y: number;
  rot: number;
}

/** What the client receives for one item: no verdict fields. */
export interface PublicItem extends Placement {
  uid: string;
  name: string;
  w: number;
  h: number;
  layers: Layer[];
  facts: Fact[];
  gauge?: Gauge;
}

export interface PublicBag {
  name: string;
  kind: BagKind;
  w: number;
  h: number;
  layers: Layer[];
  /** The bag may lie either way round on the belt. */
  rot: 0 | 180;
}

export interface PublicTray {
  index: number;
  bag: PublicBag;
  items: PublicItem[];
}

export const TRAY_W = 600;
export const TRAY_H = 375;
export const TRAYS_PER_SHIFT = 5;
