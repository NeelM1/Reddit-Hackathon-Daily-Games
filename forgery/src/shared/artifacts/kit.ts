/** Shared vocabulary and SVG drawing helpers for every artifact. */
import type { Rng } from '../rng';

export type Mode = 'normal' | 'uv';
export type Rect = { x: number; y: number; w: number; h: number };

export type FlawDef = {
  id: string;
  /** Short label for the workshop. */
  name: string;
  /** The handbook rule a genuine piece always follows. */
  rule: string;
  /** Shown after the case: what the forger got wrong. */
  reveal: string;
  /** Only visible under the UV lamp. */
  uv?: boolean;
  /** Flaws sharing a group are never combined. */
  group?: string;
};

export type ArtifactKind = string;

export type Category = 'Identity' | 'Travel' | 'Legal' | 'Certificates' | 'Money' | 'Tickets' | 'Records' | 'Art';

export interface ArtifactType<S> {
  kind: ArtifactKind;
  /** e.g. "Banknote" */
  label: string;
  category: Category;
  w: number;
  h: number;
  flaws: FlawDef[];
  spec(seed: number): S;
  /** Inner SVG markup (no <svg> wrapper) for the viewBox 0 0 w h. */
  render(spec: S, flaws: readonly string[], mode: Mode, idp: string): string;
  regions(spec: S, flaw: string): Rect[];
  /** One line for the case header, e.g. "50 Crowns, Republic of Aldmere, series 1931". */
  title(spec: S): string;
  /** Extra reference facts for the handbook (plain text lines). */
  facts(spec: S): string[];
}

export const esc = (s: string) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');

export const f1 = (n: number) => (Math.round(n * 10) / 10).toString();

export const FONT = {
  engraved: "'Cinzel', 'Times New Roman', serif",
  old: "'IM Fell English', Georgia, serif",
  type: "'Special Elite', 'Courier New', monospace",
  mono: "'Space Mono', 'Courier New', monospace",
  poster: "'Bebas Neue', Impact, sans-serif",
  western: "'Rye', Georgia, serif",
};

/** Space Mono advance width as a fraction of font size. */
export const MONO_W = 0.6125;

export type TextOpts = {
  size: number;
  fill: string;
  font?: string;
  anchor?: 'start' | 'middle' | 'end';
  weight?: number | string;
  spacing?: number;
  italic?: boolean;
  extra?: string;
};

export const text = (x: number, y: number, s: string, o: TextOpts) =>
  `<text x="${f1(x)}" y="${f1(y)}" font-family="${o.font ?? FONT.engraved}" font-size="${o.size}" fill="${o.fill}"` +
  (o.anchor ? ` text-anchor="${o.anchor}"` : '') +
  (o.weight ? ` font-weight="${o.weight}"` : '') +
  (o.spacing ? ` letter-spacing="${o.spacing}"` : '') +
  (o.italic ? ` font-style="italic"` : '') +
  (o.extra ? ` ${o.extra}` : '') +
  `>${esc(s)}</text>`;

/** Box covering monospace text drawn with `text` at (x, baseline y). */
export const monoBox = (x: number, y: number, chars: number, size: number, anchor: 'start' | 'middle' | 'end' = 'start', spacing = 0): Rect => {
  const w = chars * (size * MONO_W + spacing);
  const left = anchor === 'start' ? x : anchor === 'middle' ? x - w / 2 : x - w;
  return { x: left, y: y - size * 0.82, w, h: size * 1.05 };
};

/** Rough box for proportional text (good enough for click targets, which get padding). */
export const textBox = (x: number, y: number, s: string, size: number, anchor: 'start' | 'middle' | 'end' = 'start', em = 0.62): Rect => {
  const w = s.length * size * em;
  const left = anchor === 'start' ? x : anchor === 'middle' ? x - w / 2 : x - w;
  return { x: left, y: y - size * 0.85, w, h: size * 1.1 };
};

const pts = (p: [number, number][]) => p.map(([x, y], i) => `${i ? 'L' : 'M'}${f1(x)} ${f1(y)}`).join('');

/** Spirograph rosette: the engraved "guilloche" on banknotes and certificates. */
export function rosette(cx: number, cy: number, R: number, r: number, d: number, scale: number, steps = 720, turns?: number): string {
  const k = (R - r) / r;
  const loops = turns ?? r / gcd(Math.round(R), Math.round(r));
  const out: [number, number][] = [];
  const n = Math.round(steps * Math.max(1, loops / 4));
  for (let i = 0; i <= n; i++) {
    const t = (i / n) * Math.PI * 2 * loops;
    out.push([cx + scale * ((R - r) * Math.cos(t) + d * Math.cos(k * t)), cy + scale * ((R - r) * Math.sin(t) - d * Math.sin(k * t))]);
  }
  return pts(out) + 'Z';
}

function gcd(a: number, b: number): number {
  return b ? gcd(b, a % b) : Math.abs(a) || 1;
}

/** Sine band between x0..x1 around y (for borders). */
export function wave(x0: number, x1: number, y: number, amp: number, period: number, phase: number): string {
  const out: [number, number][] = [];
  for (let x = x0; x <= x1 + 0.01; x += period / 16) out.push([x, y + amp * Math.sin(((x - x0) / period) * Math.PI * 2 + phase)]);
  return pts(out);
}

/** Vertical version of `wave`. */
export function vwave(y0: number, y1: number, x: number, amp: number, period: number, phase: number): string {
  const out: [number, number][] = [];
  for (let y = y0; y <= y1 + 0.01; y += period / 16) out.push([x + amp * Math.sin(((y - y0) / period) * Math.PI * 2 + phase), y]);
  return pts(out);
}

/** Wobbly closed blob around a centre: used for hills, foliage and stamp edges. */
export function blob(cx: number, cy: number, rx: number, ry: number, r: Rng, wobble = 0.12, n = 14): string {
  const p: [number, number][] = [];
  for (let i = 0; i < n; i++) {
    const a = (i / n) * Math.PI * 2;
    const k = 1 + (r() - 0.5) * 2 * wobble;
    p.push([cx + Math.cos(a) * rx * k, cy + Math.sin(a) * ry * k]);
  }
  return smoothClosed(p);
}

export function smoothClosed(p: [number, number][]): string {
  const n = p.length;
  let d = '';
  for (let i = 0; i < n; i++) {
    const p0 = p[(i - 1 + n) % n]!, p1 = p[i]!, p2 = p[(i + 1) % n]!, p3 = p[(i + 2) % n]!;
    if (!i) d += `M${f1(p1[0])} ${f1(p1[1])}`;
    const c1 = [p1[0] + (p2[0] - p0[0]) / 6, p1[1] + (p2[1] - p0[1]) / 6];
    const c2 = [p2[0] - (p3[0] - p1[0]) / 6, p2[1] - (p3[1] - p1[1]) / 6];
    d += `C${f1(c1[0]!)} ${f1(c1[1]!)} ${f1(c2[0]!)} ${f1(c2[1]!)} ${f1(p2[0])} ${f1(p2[1])}`;
  }
  return d + 'Z';
}

/** Open smooth path through points. */
export function smoothOpen(p: [number, number][]): string {
  const n = p.length;
  let d = `M${f1(p[0]![0])} ${f1(p[0]![1])}`;
  for (let i = 0; i < n - 1; i++) {
    const p0 = p[Math.max(0, i - 1)]!, p1 = p[i]!, p2 = p[i + 1]!, p3 = p[Math.min(n - 1, i + 2)]!;
    const c1 = [p1[0] + (p2[0] - p0[0]) / 6, p1[1] + (p2[1] - p0[1]) / 6];
    const c2 = [p2[0] - (p3[0] - p1[0]) / 6, p2[1] - (p3[1] - p1[1]) / 6];
    d += `C${f1(c1[0]!)} ${f1(c1[1]!)} ${f1(c2[0]!)} ${f1(c2[1]!)} ${f1(p2[0])} ${f1(p2[1])}`;
  }
  return d;
}

/** Hand-signature squiggle. */
export function signature(x: number, y: number, w: number, r: Rng): string {
  const p: [number, number][] = [];
  const n = 9 + r.int(0, 4);
  for (let i = 0; i < n; i++) p.push([x + (i / (n - 1)) * w + r.range(-6, 6), y + (i % 2 ? -1 : 1) * r.range(4, 14) + r.range(-3, 3)]);
  p.push([x + w * 0.2, y + 6], [x + w * 1.05, y + 2]);
  return smoothOpen(p);
}

/** Five-point star path. */
export function star(cx: number, cy: number, r: number, inner = 0.42, points = 5, rot = -Math.PI / 2): string {
  const p: [number, number][] = [];
  for (let i = 0; i < points * 2; i++) {
    const rr = i % 2 ? r * inner : r;
    const a = rot + (i * Math.PI) / points;
    p.push([cx + Math.cos(a) * rr, cy + Math.sin(a) * rr]);
  }
  return pts(p) + 'Z';
}

/** Laurel branch arcing from angle a0 to a1 around a centre. */
export function laurel(cx: number, cy: number, rad: number, a0: number, a1: number, fill: string, leaves = 9): string {
  let out = `<path d="M${f1(cx + Math.cos(a0) * rad)} ${f1(cy + Math.sin(a0) * rad)}A${rad} ${rad} 0 0 ${a1 > a0 ? 1 : 0} ${f1(cx + Math.cos(a1) * rad)} ${f1(cy + Math.sin(a1) * rad)}" fill="none" stroke="${fill}" stroke-width="1.6"/>`;
  for (let i = 0; i < leaves; i++) {
    const a = a0 + ((a1 - a0) * (i + 0.5)) / leaves;
    const x = cx + Math.cos(a) * rad, y = cy + Math.sin(a) * rad;
    const deg = (a * 180) / Math.PI + (a1 > a0 ? 90 : -90);
    for (const s of [-1, 1]) out += `<ellipse cx="0" cy="${-7 * s}" rx="3" ry="7.5" fill="${fill}" transform="translate(${f1(x)} ${f1(y)}) rotate(${f1(deg + 35 * s)})"/>`;
  }
  return out;
}

export const pad = (r: Rect, p: number): Rect => ({ x: r.x - p, y: r.y - p, w: r.w + 2 * p, h: r.h + 2 * p });

export const inRect = (x: number, y: number, r: Rect) => x >= r.x && y >= r.y && x <= r.x + r.w && y <= r.y + r.h;
