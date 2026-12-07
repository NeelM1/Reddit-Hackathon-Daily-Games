/**
 * Compact storage for PenGPT strokes. Each coordinate is quantised to 0..4095 and written as two
 * base64url characters; a stroke is a run of x,y pairs; strokes are joined with '.'.
 * gen/pack.py writes this format.
 */
import type { StrokePoint } from './types';

const ALPHA = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789-_';
const LOOKUP: Record<string, number> = Object.fromEntries([...ALPHA].map((c, i) => [c, i]));
const Q = 4095;

export const decodeInk = (s: string): StrokePoint[] => {
  const out: StrokePoint[] = [];
  if (!s) return out;
  for (const stroke of s.split('.')) {
    for (let i = 0; i + 3 < stroke.length + 0; i += 4) {
      const x = ((LOOKUP[stroke[i]!] ?? 0) * 64 + (LOOKUP[stroke[i + 1]!] ?? 0)) / Q;
      const y = ((LOOKUP[stroke[i + 2]!] ?? 0) * 64 + (LOOKUP[stroke[i + 3]!] ?? 0)) / Q;
      out.push({ x, y, penDown: i > 0 });
    }
  }
  return out;
};

export const encodeInk = (pts: StrokePoint[]): string => {
  const enc = (v: number) => {
    const q = Math.max(0, Math.min(Q, Math.round(v * Q)));
    return ALPHA[q >> 6]! + ALPHA[q & 63]!;
  };
  const strokes: string[] = [];
  for (const p of pts) {
    if (!p.penDown || !strokes.length) strokes.push('');
    strokes[strokes.length - 1] += enc(p.x) + enc(p.y);
  }
  return strokes.join('.');
};

/** Split a flat point list into strokes (each starts at a penDown=false point). */
export const splitStrokes = (pts: StrokePoint[]): StrokePoint[][] => {
  const out: StrokePoint[][] = [];
  for (const p of pts) {
    if (!p.penDown || !out.length) out.push([]);
    out[out.length - 1]!.push(p);
  }
  return out.filter((s) => s.length > 0);
};

export const strokeCount = (pts: StrokePoint[]): number => splitStrokes(pts).length;

export const firstStrokes = (pts: StrokePoint[], n: number): StrokePoint[] => splitStrokes(pts).slice(0, n).flat();
