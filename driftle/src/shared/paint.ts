/**
 * Full-body car paint: every paintable panel of every chassis maps into one shared
 * 128×64 pixel atlas, so a paint job transfers between body styles.
 *
 * Storage: up to 16 colors + run-length-encoded 4-bit indices.
 *   wire format  `p2:<hex.hex.hex…>:<base64url(runs)>`   run = [colorIndex byte][varint length]
 * A flat paint job with a couple of decals encodes to well under 1 KB.
 */

export const ATLAS_W = 128;
export const ATLAS_H = 64;
export const MAX_COLORS = 16;
export const MAX_PAINT_CHARS = 12_000;

export type FaceName =
  | 'sideL'
  | 'sideR'
  | 'cabinL'
  | 'cabinR'
  | 'front'
  | 'back'
  | 'roof'
  | 'hood'
  | 'windshield'
  | 'rearGlass'
  | 'trunk';

export type Rect = { x: number; y: number; w: number; h: number };

/**
 * Atlas layout. Face-local coordinates: u runs left→right *as seen by someone looking at that
 * panel* (so numbers read correctly on both doors), v runs bottom→top (top faces: tail→nose).
 */
export const FACES: Record<FaceName, Rect> = {
  sideL: { x: 0, y: 0, w: 64, h: 12 },
  sideR: { x: 64, y: 0, w: 64, h: 12 },
  cabinL: { x: 0, y: 12, w: 40, h: 12 },
  cabinR: { x: 40, y: 12, w: 40, h: 12 },
  front: { x: 80, y: 12, w: 24, h: 10 },
  back: { x: 104, y: 12, w: 24, h: 10 },
  roof: { x: 0, y: 24, w: 26, h: 24 },
  hood: { x: 26, y: 24, w: 28, h: 20 },
  windshield: { x: 54, y: 24, w: 26, h: 16 },
  rearGlass: { x: 80, y: 24, w: 26, h: 12 },
  trunk: { x: 106, y: 24, w: 22, h: 14 },
};

export const FACE_NAMES = Object.keys(FACES).filter((k): k is FaceName => k in FACES);

export const faceAt = (x: number, y: number): FaceName | null => {
  for (const name of FACE_NAMES) {
    const r = FACES[name];
    if (x >= r.x && x < r.x + r.w && y >= r.y && y < r.y + r.h) return name;
  }
  return null;
};

const HEX_RE = /^#[0-9a-f]{6}$/;
export const isHex = (v: unknown): v is string => typeof v === 'string' && HEX_RE.test(v);

const B64 = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789-_';
const B64_INDEX = new Map<string, number>([...B64].map((c, i) => [c, i]));

const bytesToB64 = (bytes: number[]): string => {
  let out = '';
  for (let i = 0; i < bytes.length; i += 3) {
    const a = bytes[i] ?? 0;
    const b = bytes[i + 1] ?? 0;
    const c = bytes[i + 2] ?? 0;
    const n = (a << 16) | (b << 8) | c;
    const chars = i + 2 < bytes.length ? 4 : i + 1 < bytes.length ? 3 : 2;
    for (let k = 0; k < chars; k++) out += B64[(n >> (18 - 6 * k)) & 63] ?? 'A';
  }
  return out;
};

const b64ToBytes = (s: string): number[] | null => {
  const out: number[] = [];
  for (let i = 0; i < s.length; i += 4) {
    const chunk = s.slice(i, i + 4);
    let n = 0;
    for (let k = 0; k < 4; k++) {
      const ch = chunk[k];
      const v = ch === undefined ? 0 : B64_INDEX.get(ch);
      if (v === undefined) return null;
      n |= v << (18 - 6 * k);
    }
    const count = chunk.length === 4 ? 3 : chunk.length === 3 ? 2 : chunk.length === 2 ? 1 : 0;
    if (count >= 1) out.push((n >> 16) & 255);
    if (count >= 2) out.push((n >> 8) & 255);
    if (count >= 3) out.push(n & 255);
  }
  return out;
};

/** Editable paint job. */
export class PaintJob {
  readonly pixels: Uint8Array;
  palette: string[];

  constructor(palette: string[], pixels?: Uint8Array) {
    this.palette = palette.length ? palette.slice(0, MAX_COLORS) : ['#ef4444'];
    this.pixels = pixels ?? new Uint8Array(ATLAS_W * ATLAS_H);
  }

  static solid(color: string): PaintJob {
    return new PaintJob([color]);
  }

  clone(): PaintJob {
    return new PaintJob(this.palette.slice(), this.pixels.slice());
  }

  /** Index for a color, adding it to the palette (or reusing the nearest when full). */
  colorIndex(hex: string): number {
    const c = hex.toLowerCase();
    const found = this.palette.indexOf(c);
    if (found >= 0) return found;
    this.compact();
    if (this.palette.length < MAX_COLORS) {
      this.palette.push(c);
      return this.palette.length - 1;
    }
    return nearestIndex(this.palette, c);
  }

  /** Drops palette entries that no pixel uses (keeps index 0, the base coat). */
  compact(): void {
    const used = new Set<number>([0]);
    for (const p of this.pixels) used.add(p);
    if (used.size === this.palette.length) return;
    const remap = new Map<number, number>();
    const next: string[] = [];
    this.palette.forEach((c, i) => {
      if (used.has(i)) {
        remap.set(i, next.length);
        next.push(c);
      }
    });
    for (let i = 0; i < this.pixels.length; i++) this.pixels[i] = remap.get(this.pixels[i] ?? 0) ?? 0;
    this.palette = next;
  }

  get(x: number, y: number): string {
    return this.palette[this.pixels[y * ATLAS_W + x] ?? 0] ?? '#000000';
  }

  set(x: number, y: number, hex: string): void {
    if (x < 0 || y < 0 || x >= ATLAS_W || y >= ATLAS_H) return;
    this.pixels[y * ATLAS_W + x] = this.colorIndex(hex);
  }

  /** Flood fill, confined to the panel that was clicked. */
  fill(x: number, y: number, hex: string): void {
    const face = faceAt(x, y);
    if (!face) return;
    const r = FACES[face];
    const target = this.pixels[y * ATLAS_W + x];
    const idx = this.colorIndex(hex);
    if (target === idx) return;
    const stack: Array<[number, number]> = [[x, y]];
    while (stack.length) {
      const item = stack.pop();
      if (!item) break;
      const [px, py] = item;
      if (px < r.x || py < r.y || px >= r.x + r.w || py >= r.y + r.h) continue;
      const i = py * ATLAS_W + px;
      if (this.pixels[i] !== target) continue;
      this.pixels[i] = idx;
      stack.push([px + 1, py], [px - 1, py], [px, py + 1], [px, py - 1]);
    }
  }

  /** Paint a face-local rectangle (u, v in 0..1, v up). */
  faceRect(face: FaceName, u0: number, v0: number, u1: number, v1: number, hex: string): void {
    const r = FACES[face];
    const x0 = Math.round(r.x + Math.min(u0, u1) * r.w);
    const x1 = Math.round(r.x + Math.max(u0, u1) * r.w);
    const y0 = Math.round(r.y + (1 - Math.max(v0, v1)) * r.h);
    const y1 = Math.round(r.y + (1 - Math.min(v0, v1)) * r.h);
    for (let y = y0; y < y1; y++) for (let x = x0; x < x1; x++) this.set(x, y, hex);
  }

  /** Paint a face-local predicate over every pixel of a panel. */
  facePaint(face: FaceName, hex: string, test: (u: number, v: number) => boolean): void {
    const r = FACES[face];
    for (let y = 0; y < r.h; y++) {
      for (let x = 0; x < r.w; x++) {
        const u = (x + 0.5) / r.w;
        const v = 1 - (y + 0.5) / r.h;
        if (test(u, v)) this.set(r.x + x, r.y + y, hex);
      }
    }
  }

  encode(): string {
    this.compact();
    const bytes: number[] = [];
    let i = 0;
    while (i < this.pixels.length) {
      const c = this.pixels[i] ?? 0;
      let n = 1;
      while (i + n < this.pixels.length && this.pixels[i + n] === c) n++;
      bytes.push(c);
      let len = n;
      while (len >= 128) {
        bytes.push((len & 127) | 128);
        len >>>= 7;
      }
      bytes.push(len);
      i += n;
    }
    return `p2:${this.palette.map((c) => c.slice(1)).join('.')}:${bytesToB64(bytes)}`;
  }

  static decode(raw: string): PaintJob | null {
    if (typeof raw !== 'string' || raw.length > MAX_PAINT_CHARS) return null;
    const parts = raw.split(':');
    if (parts.length !== 3 || parts[0] !== 'p2') return null;
    const palette = (parts[1] ?? '').split('.').map((h) => `#${h.toLowerCase()}`);
    if (!palette.length || palette.length > MAX_COLORS || !palette.every(isHex)) return null;
    const bytes = b64ToBytes(parts[2] ?? '');
    if (!bytes) return null;
    const pixels = new Uint8Array(ATLAS_W * ATLAS_H);
    let at = 0;
    let i = 0;
    while (i < bytes.length) {
      const c = bytes[i++] ?? 0;
      if (c >= palette.length) return null;
      let len = 0;
      let shift = 0;
      for (;;) {
        const b = bytes[i++];
        if (b === undefined || shift > 21) return null;
        len |= (b & 127) << shift;
        if (!(b & 128)) break;
        shift += 7;
      }
      if (len < 1 || at + len > pixels.length) return null;
      pixels.fill(c, at, at + len);
      at += len;
    }
    if (at !== pixels.length) return null;
    return new PaintJob(palette, pixels);
  }
}

const rgb = (hex: string): [number, number, number] => [
  parseInt(hex.slice(1, 3), 16),
  parseInt(hex.slice(3, 5), 16),
  parseInt(hex.slice(5, 7), 16),
];

const nearestIndex = (palette: string[], hex: string): number => {
  const [r, g, b] = rgb(hex);
  let best = 0;
  let bestD = Infinity;
  palette.forEach((c, i) => {
    const [r2, g2, b2] = rgb(c);
    const d = (r - r2) ** 2 + (g - g2) ** 2 + (b - b2) ** 2;
    if (d < bestD) {
      bestD = d;
      best = i;
    }
  });
  return best;
};

export const contrastInk = (hex: string): string => {
  const [r, g, b] = rgb(hex);
  return 0.299 * r + 0.587 * g + 0.114 * b > 150 ? '#111827' : '#f8fafc';
};

/* ───────────────────────── decals ───────────────────────── */

const TOPS: FaceName[] = ['hood', 'roof', 'trunk', 'windshield', 'rearGlass'];
const ENDS: FaceName[] = ['front', 'back'];
const SIDES: FaceName[] = ['sideL', 'sideR'];
const CABINS: FaceName[] = ['cabinL', 'cabinR'];

const DIGITS: readonly string[] = [
  '111101101101111',
  '010110010010111',
  '111001111100111',
  '111001111001111',
  '101101111001001',
  '111100111001111',
  '111100111101111',
  '111001010010010',
  '111101111101111',
  '111101111001111',
];

/** Race roundel with a digit, centered at (cu, cv) on a panel. */
const roundel = (job: PaintJob, face: FaceName, cu: number, cv: number, digit: number, ring: string, ink: string): void => {
  const r = FACES[face];
  const cx = r.x + cu * r.w;
  const cy = r.y + (1 - cv) * r.h;
  const rad = Math.min(r.h * 0.42, r.w * 0.2);
  for (let y = Math.floor(cy - rad); y <= Math.ceil(cy + rad); y++) {
    for (let x = Math.floor(cx - rad); x <= Math.ceil(cx + rad); x++) {
      if ((x + 0.5 - cx) ** 2 + (y + 0.5 - cy) ** 2 <= rad * rad) job.set(x, y, ring);
    }
  }
  const glyph = DIGITS[Math.abs(digit) % 10] ?? '';
  const scale = Math.max(1, Math.floor((rad * 1.3) / 5));
  const gx = Math.round(cx - (3 * scale) / 2);
  const gy = Math.round(cy - (5 * scale) / 2);
  for (let row = 0; row < 5; row++) {
    for (let col = 0; col < 3; col++) {
      if (glyph[row * 3 + col] !== '1') continue;
      for (let sy = 0; sy < scale; sy++) for (let sx = 0; sx < scale; sx++) job.set(gx + col * scale + sx, gy + row * scale + sy, ink);
    }
  }
};

export type DecalId = 'stripes' | 'sideStripe' | 'number' | 'flames' | 'checker' | 'twoTone' | 'base';

export const DECALS: ReadonlyArray<{ id: DecalId; name: string }> = [
  { id: 'stripes', name: 'Racing Stripes' },
  { id: 'sideStripe', name: 'Side Stripe' },
  { id: 'number', name: 'Race Number' },
  { id: 'flames', name: 'Flames' },
  { id: 'checker', name: 'Checker Roof' },
  { id: 'twoTone', name: 'Two-Tone' },
  { id: 'base', name: 'Repaint Base' },
];

export const applyDecal = (job: PaintJob, decal: DecalId, color: string, digit = 7): void => {
  switch (decal) {
    case 'stripes':
      for (const f of [...TOPS, ...ENDS]) {
        job.faceRect(f, 0.34, 0, 0.45, 1, color);
        job.faceRect(f, 0.55, 0, 0.66, 1, color);
      }
      break;
    case 'sideStripe':
      for (const f of SIDES) job.faceRect(f, 0, 0.5, 1, 0.68, color);
      break;
    case 'number':
      for (const f of SIDES) roundel(job, f, 0.5, 0.5, digit, '#f8fafc', '#111827');
      roundel(job, 'hood', 0.5, 0.5, digit, '#f8fafc', '#111827');
      roundel(job, 'roof', 0.5, 0.5, digit, '#f8fafc', '#111827');
      break;
    case 'flames':
      job.facePaint('hood', color, (u, v) => v > 0.35 + 0.25 * Math.abs(Math.sin(u * Math.PI * 4)));
      job.facePaint('front', color, () => true);
      // left door: u runs front→rear; right door: rear→front
      job.facePaint('sideL', color, (u, v) => u < 0.42 - 0.18 * Math.abs(Math.sin(v * Math.PI * 3)));
      job.facePaint('sideR', color, (u, v) => u > 0.58 + 0.18 * Math.abs(Math.sin(v * Math.PI * 3)));
      break;
    case 'checker': {
      const r = FACES.roof;
      for (let y = 0; y < r.h; y++) for (let x = 0; x < r.w; x++) {
        if ((Math.floor(x / 3) + Math.floor(y / 3)) % 2 === 0) job.set(r.x + x, r.y + y, '#111827');
        else job.set(r.x + x, r.y + y, '#f8fafc');
      }
      break;
    }
    case 'twoTone':
      for (const f of [...CABINS, 'roof' as const, 'windshield' as const, 'rearGlass' as const]) job.faceRect(f, 0, 0, 1, 1, color);
      break;
    case 'base': {
      job.palette = [color.toLowerCase()];
      job.pixels.fill(0);
      break;
    }
  }
};

/** A distinct default paint job for every driver. */
export const defaultPaint = (seedText: string): PaintJob => {
  let h = 0;
  for (let i = 0; i < seedText.length; i++) h = (Math.imul(h, 31) + seedText.charCodeAt(i)) >>> 0;
  const bases = ['#f5b82e', '#ef4444', '#3b82f6', '#22c55e', '#f8fafc', '#ec4899', '#f97316', '#14b8a6'];
  const base = bases[h % bases.length] ?? '#f5b82e';
  const job = PaintJob.solid(base);
  const style = (h >>> 4) % 3;
  if (style === 0) applyDecal(job, 'stripes', contrastInk(base) === '#111827' ? '#111827' : '#f8fafc');
  if (style === 1) applyDecal(job, 'number', base, (h >>> 8) % 10);
  if (style === 2) applyDecal(job, 'sideStripe', contrastInk(base));
  return job;
};
