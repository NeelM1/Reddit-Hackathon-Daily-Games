/**
 * Pen-plotter playback for PenGPT strokes on a 2D canvas: the pen travels in the air between
 * strokes, lands, and inks each stroke at a steady speed with a nib taper and a little pooling on
 * tight turns, the way a fountain pen behaves.
 */
import type { StrokePoint } from '../../shared/types';

export interface Pt {
  x: number;
  y: number;
}

interface Stroke {
  pts: Pt[];
  cum: number[]; // cumulative length at each point
  len: number;
  seed: number;
}

export interface Frame {
  size: number; // css px of the square canvas
  pad: number; // css px margin inside the sheet
}

const toPx = (p: StrokePoint, f: Frame): Pt => ({ x: f.pad + p.x * (f.size - 2 * f.pad), y: f.pad + p.y * (f.size - 2 * f.pad) });

export const buildStrokes = (pts: StrokePoint[], f: Frame): Stroke[] => {
  const out: Stroke[] = [];
  let cur: Pt[] = [];
  const flush = () => {
    if (!cur.length) return;
    const cum = [0];
    for (let i = 1; i < cur.length; i++) cum.push(cum[i - 1]! + Math.hypot(cur[i]!.x - cur[i - 1]!.x, cur[i]!.y - cur[i - 1]!.y));
    out.push({ pts: cur, cum, len: cum[cum.length - 1]!, seed: out.length * 7.31 });
    cur = [];
  };
  for (const p of pts) {
    if (!p.penDown) flush();
    cur.push(toPx(p, f));
  }
  flush();
  return out;
};

export interface InkStyle {
  color: string;
  width: number;
  /** 0 = constant width (ghost pen), 1 = full nib behaviour. */
  nib: number;
  dash?: [number, number];
  /** Sketchy double pass for the ghost pen. */
  jitter?: number;
}

const segWidth = (s: Stroke, i: number, style: InkStyle): number => {
  if (!style.nib) return style.width;
  const at = s.cum[i]!;
  const L = Math.max(s.len, 1);
  const taper = Math.min(1, at / (0.07 * L + 2), (L - at) / (0.09 * L + 2));
  let turn = 0;
  if (i > 0 && i < s.pts.length - 1) {
    const a = s.pts[i - 1]!;
    const b = s.pts[i]!;
    const c = s.pts[i + 1]!;
    const ux = b.x - a.x;
    const uy = b.y - a.y;
    const vx = c.x - b.x;
    const vy = c.y - b.y;
    const den = Math.hypot(ux, uy) * Math.hypot(vx, vy) || 1;
    turn = 1 - (ux * vx + uy * vy) / den; // 0 straight .. 2 reversal
  }
  const wobble = 0.08 * Math.sin(at * 0.09 + s.seed);
  const w = style.width * (0.62 + 0.38 * Math.sqrt(Math.max(0, taper)) + 0.22 * Math.min(1, turn) + wobble);
  return w * (1 - style.nib) + w * style.nib;
};

/** Draw stroke `s` from length a to b. */
const drawSpan = (ctx: CanvasRenderingContext2D, s: Stroke, a: number, b: number, style: InkStyle) => {
  if (b <= a && s.pts.length > 1) return;
  ctx.strokeStyle = style.color;
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';
  if (s.pts.length === 1) {
    const p = s.pts[0]!;
    ctx.beginPath();
    ctx.lineWidth = style.width;
    ctx.moveTo(p.x, p.y);
    ctx.lineTo(p.x + 0.01, p.y + 0.01);
    ctx.stroke();
    return;
  }
  const passes = style.jitter
    ? [
        { dx: style.jitter, dy: -style.jitter * 0.6, alpha: 1, dash: style.dash },
        { dx: -style.jitter * 0.7, dy: style.jitter * 0.8, alpha: 0.35, dash: undefined },
      ]
    : [{ dx: 0, dy: 0, alpha: 1, dash: style.dash }];
  for (const pass of passes) {
    ctx.globalAlpha = pass.alpha;
    ctx.setLineDash(pass.dash ?? []);
    for (let i = 1; i < s.pts.length; i++) {
      const c0 = s.cum[i - 1]!;
      const c1 = s.cum[i]!;
      if (c1 <= a) continue;
      if (c0 >= b) break;
      const p0 = s.pts[i - 1]!;
      const p1 = s.pts[i]!;
      const seg = c1 - c0 || 1;
      const t0 = Math.max(0, (a - c0) / seg);
      const t1 = Math.min(1, (b - c0) / seg);
      ctx.beginPath();
      ctx.lineWidth = segWidth(s, i, style);
      if (pass.dash) ctx.lineDashOffset = -(c0 + t0 * seg);
      ctx.moveTo(p0.x + (p1.x - p0.x) * t0 + pass.dx, p0.y + (p1.y - p0.y) * t0 + pass.dy);
      ctx.lineTo(p0.x + (p1.x - p0.x) * t1 + pass.dx, p0.y + (p1.y - p0.y) * t1 + pass.dy);
      ctx.stroke();
    }
  }
  ctx.globalAlpha = 1;
  ctx.setLineDash([]);
};

export const drawAll = (ctx: CanvasRenderingContext2D, strokes: Stroke[], style: InkStyle) => {
  for (const s of strokes) drawSpan(ctx, s, 0, s.len, style);
};

export interface Nib {
  x: number;
  y: number;
  down: boolean;
}

interface Step {
  kind: 'travel' | 'ink';
  from?: Pt;
  to?: Pt;
  stroke?: Stroke;
  dur: number;
}

/**
 * Animate strokes. Returns a cancel function. `onNib` gets the pen position every frame (null at the
 * end); `onDone` fires once everything is inked.
 */
export const animate = (
  ctx: CanvasRenderingContext2D,
  strokes: Stroke[],
  style: InkStyle,
  opts: { seconds: number; onNib?: (n: Nib | null) => void; onDone?: () => void; start?: Pt },
): (() => void) => {
  const inkLen = strokes.reduce((s, k) => s + k.len, 0) || 1;
  const speed = inkLen / (opts.seconds * 1000 * 0.82); // px per ms while inking
  const steps: Step[] = [];
  let pen: Pt = opts.start ?? { x: ctx.canvas.clientWidth || 300, y: 0 };
  for (const s of strokes) {
    const first = s.pts[0]!;
    const hop = Math.hypot(first.x - pen.x, first.y - pen.y);
    steps.push({ kind: 'travel', from: pen, to: first, dur: 70 + hop / (speed * 3.2) });
    steps.push({ kind: 'ink', stroke: s, dur: Math.max(40, s.len / speed) });
    pen = s.pts[s.pts.length - 1]!;
  }
  // Fixed per-stroke costs add up on dense sketches: squeeze the whole plan back into the budget.
  const total = steps.reduce((s, st) => s + st.dur, 0);
  const squeeze = Math.min(1, (opts.seconds * 1000) / total);
  for (const st of steps) st.dur *= squeeze;
  let i = 0;
  let stepStart = -1;
  let drawnTo = 0;
  let raf = 0;
  let live = true;
  const tick = (now: number) => {
    if (!live) return;
    if (stepStart < 0) stepStart = now;
    let budget = 400; // advance through every step whose time has passed (frames can be slow or throttled)
    while (i < steps.length && budget-- > 0) {
      const st = steps[i]!;
      const t = Math.min(1, (now - stepStart) / st.dur);
      if (st.kind === 'travel') {
        const e = t < 0.5 ? 2 * t * t : 1 - (-2 * t + 2) ** 2 / 2;
        opts.onNib?.({ x: st.from!.x + (st.to!.x - st.from!.x) * e, y: st.from!.y + (st.to!.y - st.from!.y) * e, down: false });
      } else {
        const s = st.stroke!;
        const upTo = s.len * t;
        drawSpan(ctx, s, drawnTo, upTo, style);
        drawnTo = upTo;
        let k = 1;
        while (k < s.cum.length - 1 && s.cum[k]! < upTo) k++;
        const p0 = s.pts[k - 1] ?? s.pts[0]!;
        const p1 = s.pts[k] ?? p0;
        const seg = (s.cum[k] ?? 0) - (s.cum[k - 1] ?? 0) || 1;
        const f = Math.max(0, Math.min(1, (upTo - (s.cum[k - 1] ?? 0)) / seg));
        opts.onNib?.({ x: p0.x + (p1.x - p0.x) * f, y: p0.y + (p1.y - p0.y) * f, down: true });
      }
      if (t < 1) break;
      i++;
      drawnTo = 0;
      stepStart += st.dur; // carry the leftover time into the next step
    }
    if (i >= steps.length) {
      opts.onNib?.(null);
      opts.onDone?.();
      return;
    }
    raf = requestAnimationFrame(tick);
  };
  raf = requestAnimationFrame(tick);
  return () => {
    live = false;
    cancelAnimationFrame(raf);
  };
};

/** Fit a canvas to css size × devicePixelRatio and return its context scaled to css px. */
export const fitCanvas = (c: HTMLCanvasElement, size: number): CanvasRenderingContext2D => {
  const dpr = Math.min(3, window.devicePixelRatio || 1);
  c.width = Math.round(size * dpr);
  c.height = Math.round(size * dpr);
  c.style.width = `${size}px`;
  c.style.height = `${size}px`;
  const ctx = c.getContext('2d')!;
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  ctx.clearRect(0, 0, size, size);
  return ctx;
};

export const prefersReducedMotion = (): boolean =>
  typeof window !== 'undefined' && !!window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
