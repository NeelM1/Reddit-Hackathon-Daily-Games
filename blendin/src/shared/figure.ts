/**
 * The hider's body: a plain white humanoid built from capsules (segments with a radius).
 * The same geometry draws the body on the client and checks shotgun hits on the server,
 * so what you see is exactly what can be hit.
 *
 * Local space: pelvis at (0,0), y down, a standing body is about 0.93 units tall.
 * Avatar bodies (the player's Reddit avatar) are a bitmask in a box 1 unit tall instead.
 * World space: scene pixels (SCENE_W x SCENE_H). A figure maps local -> world by
 * flip (mirror x), scale by `size`, rotate by `rot`, then translate to (x, y).
 */

export const SCENE_W = 1200;
export const SCENE_H = 900;

/** Paint texture covers local [-TEX_HALF, TEX_HALF]^2 at TEX_PX pixels square. */
export const TEX_HALF = 0.6;
export const TEX_PX = 320;

export const MIN_SIZE = 40;
export const MAX_SIZE = 560;

export type PoseId = 'upright' | 'starfish' | 'curl' | 'sit' | 'lean';

type PoseAngles = {
  label: string;
  hint: string;
  /** 1 = facing you, ~0.3 = side-on (shoulders and hips overlap). */
  width: number;
  torso: number;
  head: number;
  /** [upper, lower-relative] in degrees; 0 points down, +90 points right. */
  armR: [number, number];
  armL: [number, number];
  legR: [number, number];
  legL: [number, number];
};

/** The pose wheel. Angles in degrees: dir(θ) = (sin θ, cos θ), so 0 is down and 180 is up. */
export const POSES: Record<PoseId, PoseAngles> = {
  upright: {
    label: 'Upright', hint: 'Tall and straight. Good against poles, trees and doorframes.',
    width: 1, torso: 180, head: 0, armR: [9, -4], armL: [-9, 4], legR: [4, 0], legL: [-4, 0],
  },
  starfish: {
    label: 'Starfish', hint: 'Spread flat. Good on walls, floors and big patterns.',
    width: 1, torso: 180, head: 0, armR: [122, 0], armL: [-122, 0], legR: [27, 0], legL: [-27, 0],
  },
  curl: {
    label: 'Curl', hint: 'Balled up small. Turns you into a rock, a bag, a bush.',
    width: 0.32, torso: 152, head: -34, armR: [12, 66], armL: [6, 72], legR: [122, -132], legL: [116, -128],
  },
  sit: {
    label: 'Sit', hint: 'Seated side-on. Tricky: needs a ledge or chair to sell it.',
    width: 0.32, torso: 174, head: 4, armR: [22, 58], armL: [16, 62], legR: [92, -92], legL: [88, -86],
  },
  lean: {
    label: 'Lean', hint: 'Slouched with crossed legs. The hardest to pull off.',
    width: 1, torso: 191, head: -9, armR: [13, -6], armL: [-34, 76], legR: [-11, 5], legL: [-3, -2],
  },
};
export const POSE_IDS = Object.keys(POSES) as PoseId[];

export type Capsule = { ax: number; ay: number; bx: number; by: number; r: number };

const rad = (d: number) => (d * Math.PI) / 180;
const dir = (deg: number): [number, number] => [Math.sin(rad(deg)), Math.cos(rad(deg))];

const cache = new Map<PoseId, Capsule[]>();

/** Capsules of a pose in local space. */
export function poseCapsules(pose: PoseId): Capsule[] {
  const hit = cache.get(pose);
  if (hit) return hit;
  const p = POSES[pose];
  const [tx, ty] = dir(p.torso);
  const rx = -ty * p.width, ry = tx * p.width; // body's right, squashed when side-on
  const neck: [number, number] = [tx * 0.3, ty * 0.3];
  const [hx, hy] = dir(p.torso + p.head);
  const head: [number, number] = [neck[0] + hx * 0.1, neck[1] + hy * 0.1];
  const caps: Capsule[] = [];
  const seg = (a: [number, number], b: [number, number], r: number) => caps.push({ ax: a[0], ay: a[1], bx: b[0], by: b[1], r });
  const dot = (a: [number, number], r: number) => seg(a, a, r);
  const limb = (root: [number, number], [up, low]: [number, number], l1: number, l2: number, r1: number, r2: number, end: number) => {
    const [ux, uy] = dir(up);
    const joint: [number, number] = [root[0] + ux * l1, root[1] + uy * l1];
    const [lx, ly] = dir(up + low);
    const tip: [number, number] = [joint[0] + lx * l2, joint[1] + ly * l2];
    seg(root, joint, r1);
    seg(joint, tip, r2);
    dot(tip, end);
  };
  // torso, hips, shoulders, neck, head
  seg([tx * 0.02, ty * 0.02], [tx * 0.27, ty * 0.27], 0.078);
  seg([-rx * 0.048, -ry * 0.048], [rx * 0.048, ry * 0.048], 0.062);
  const sh = (s: number): [number, number] => [neck[0] + rx * 0.085 * s - tx * 0.03, neck[1] + ry * 0.085 * s - ty * 0.03];
  seg(sh(-1), sh(1), 0.05);
  seg(neck, head, 0.032);
  dot(head, 0.066);
  // limbs
  limb(sh(1), p.armR, 0.16, 0.15, 0.033, 0.028, 0.032);
  limb(sh(-1), p.armL, 0.16, 0.15, 0.033, 0.028, 0.032);
  const hip = (s: number): [number, number] => [rx * 0.052 * s, ry * 0.052 * s];
  limb(hip(1), p.legR, 0.235, 0.225, 0.05, 0.039, 0.036);
  limb(hip(-1), p.legL, 0.235, 0.225, 0.05, 0.039, 0.036);
  cache.set(pose, caps);
  return caps;
}

import { snooBounds, snooRay } from './snoo';

export type BodyKind = 'mannequin' | 'avatar' | 'snoo';

/** Avatar silhouettes are bitmasks MASK_H rows tall; width follows the avatar's aspect. */
export const MASK_H = 256;
export const maskW = (aspect: number) => Math.max(1, Math.round(MASK_H * aspect));

export type Figure = {
  /** Missing on older hides = mannequin. */
  kind?: BodyKind;
  /** Snoo only: turn around the vertical axis, radians. */
  yaw?: number;
  /** Avatar only: width / height of the local box (height is 1 unit, centred on 0,0). */
  aspect?: number;
  /** Avatar only: base64 bitmask, row-major, maskW(aspect) x MASK_H, MSB first. */
  mask?: string;
  pose: PoseId;
  x: number;
  y: number;
  /** World pixels per local unit (a standing body is ~0.93 * size tall). */
  size: number;
  /** Radians, clockwise. */
  rot: number;
  flip: boolean;
};

/** World point -> local point. */
export function toLocal(f: Figure, wx: number, wy: number): [number, number] {
  const dx = wx - f.x, dy = wy - f.y;
  const c = Math.cos(-f.rot), s = Math.sin(-f.rot);
  let lx = (dx * c - dy * s) / f.size;
  const ly = (dx * s + dy * c) / f.size;
  if (f.flip) lx = -lx;
  return [lx, ly];
}

/** Local point -> world point. */
export function toWorld(f: Figure, lx: number, ly: number): [number, number] {
  const x = (f.flip ? -lx : lx) * f.size, y = ly * f.size;
  const c = Math.cos(f.rot), s = Math.sin(f.rot);
  return [f.x + x * c - y * s, f.y + x * s + y * c];
}

/** Distance from a point to a capsule's axis, divided by its radius (<1 = inside). */
export function capsuleDepth(c: Capsule, px: number, py: number): number {
  const vx = c.bx - c.ax, vy = c.by - c.ay;
  const len2 = vx * vx + vy * vy;
  const t = len2 ? Math.max(0, Math.min(1, ((px - c.ax) * vx + (py - c.ay) * vy) / len2)) : 0;
  const dx = px - (c.ax + vx * t), dy = py - (c.ay + vy * t);
  return Math.sqrt(dx * dx + dy * dy) / c.r;
}

/** Smallest normalised depth over all capsules at a local point (<1 = on the body). */
export function bodyDepth(pose: PoseId, lx: number, ly: number): number {
  let best = Infinity;
  for (const c of poseCapsules(pose)) {
    const d = capsuleDepth(c, lx, ly);
    if (d < best) best = d;
  }
  return best;
}

const b64 = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/';
export function decodeBase64(s: string): Uint8Array {
  const clean = s.replace(/[^A-Za-z0-9+/]/g, '');
  const out = new Uint8Array(Math.floor((clean.length * 3) / 4));
  let o = 0, buf = 0, bits = 0;
  for (const ch of clean) {
    buf = (buf << 6) | b64.indexOf(ch);
    bits += 6;
    if (bits >= 8) { bits -= 8; out[o++] = (buf >> bits) & 255; }
  }
  return out.subarray(0, o);
}
export function encodeBase64(bytes: Uint8Array): string {
  let s = '';
  for (let i = 0; i < bytes.length; i += 3) {
    const n = (bytes[i]! << 16) | ((bytes[i + 1] ?? 0) << 8) | (bytes[i + 2] ?? 0);
    s += b64[(n >> 18) & 63]! + b64[(n >> 12) & 63]! + (i + 1 < bytes.length ? b64[(n >> 6) & 63] : '=') + (i + 2 < bytes.length ? b64[n & 63] : '=');
  }
  return s;
}

const masks = new Map<string, Uint8Array>();
function maskBits(mask: string): Uint8Array {
  let m = masks.get(mask);
  if (!m) {
    if (masks.size > 64) masks.clear();
    m = decodeBase64(mask);
    masks.set(mask, m);
  }
  return m;
}

/** Is local point (lx, ly) on an avatar's silhouette? */
export function onAvatar(aspect: number, mask: string, lx: number, ly: number): boolean {
  const w = maskW(aspect);
  const u = Math.floor((lx / aspect + 0.5) * w), v = Math.floor((ly + 0.5) * MASK_H);
  if (u < 0 || v < 0 || u >= w || v >= MASK_H) return false;
  const i = v * w + u;
  return ((maskBits(mask)[i >> 3] ?? 0) >> (7 - (i & 7)) & 1) === 1;
}

export const isAvatar = (f: Figure): f is Figure & { aspect: number; mask: string } => f.kind === 'avatar' && !!f.mask && !!f.aspect;

export function insideBody(f: Figure, wx: number, wy: number): boolean {
  const [lx, ly] = toLocal(f, wx, wy);
  if (isAvatar(f)) return onAvatar(f.aspect, f.mask, lx, ly);
  if (f.kind === 'snoo') return snooRay(f.pose, f.yaw ?? 0, lx, ly) !== null;
  return bodyDepth(f.pose, lx, ly) < 1;
}

/** Axis-aligned world bounds of a figure. */
export function worldBounds(f: Figure): { x0: number; y0: number; x1: number; y1: number } {
  let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
  if (isAvatar(f) || f.kind === 'snoo') {
    const sb = f.kind === 'snoo' ? snooBounds(f.pose, f.yaw ?? 0) : { x0: -f.aspect! / 2, y0: -0.5, x1: f.aspect! / 2, y1: 0.5 };
    for (const [px, py] of [[sb.x0, sb.y0], [sb.x1, sb.y0], [sb.x0, sb.y1], [sb.x1, sb.y1]] as const) {
      const [wx, wy] = toWorld(f, px, py);
      x0 = Math.min(x0, wx); y0 = Math.min(y0, wy); x1 = Math.max(x1, wx); y1 = Math.max(y1, wy);
    }
    return { x0, y0, x1, y1 };
  }
  for (const c of poseCapsules(f.pose)) {
    for (const [px, py] of [[c.ax, c.ay], [c.bx, c.by]] as const) {
      const [wx, wy] = toWorld(f, px, py);
      const r = c.r * f.size;
      x0 = Math.min(x0, wx - r); y0 = Math.min(y0, wy - r);
      x1 = Math.max(x1, wx + r); y1 = Math.max(y1, wy + r);
    }
  }
  return { x0, y0, x1, y1 };
}

/* ───────── the seeker's shotgun ───────── */

/** Pellet spread radius in scene pixels. */
export const SPREAD = 15;
/** Minimum time between shots (pump action), ms. */
export const PUMP_MS = 650;

/** Fixed pellet pattern for shot #i: one centre pellet and a ring of 8 that turns each shot. */
export function pellets(x: number, y: number, i: number): [number, number][] {
  const out: [number, number][] = [[x, y]];
  const turn = i * 0.7;
  for (let k = 0; k < 8; k++) {
    const a = turn + (k * Math.PI) / 4;
    const r = SPREAD * (k % 2 ? 1 : 0.55);
    out.push([x + Math.cos(a) * r, y + Math.sin(a) * r]);
  }
  return out;
}

export function shotHits(f: Figure, x: number, y: number, i: number): boolean {
  return pellets(x, y, i).some(([px, py]) => insideBody(f, px, py));
}
