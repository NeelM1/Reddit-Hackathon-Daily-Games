/**
 * Canvas drawing for Cantilever. No physics import: takes plain block poses so the feed splash
 * can draw a blueprint without loading Matter.
 *
 * World: metres, y down, datum y = 0. Screen: CSS px.
 */
import { FOOT, type Blueprint } from '../../shared/blueprints';
import { MATERIALS, SHAPES, rotate, worldParts, type MaterialId, type PlacedBlock, type ShapeId, type Vec } from '../../shared/shapes';

export const INK = '#1E1E1E';
export const PAPER = '#F4F1EA';
export const RULE = '#DDD7CC';
export const RULE_TEXT = '#9A9283';
export const SAGE = '#5F7A61';
export const SAGE_DARK = '#4A614C';
export const SAGE_LIGHT = '#7E9880';
export const SLATE = '#3D405B';
export const BRASS = '#C9A227';
export const TERRA = '#C85A32';

export const MONO = "'JetBrains Mono', ui-monospace, monospace";
export const DISPLAY = "'Space Grotesk', system-ui, sans-serif";

export interface Camera {
  /** px per metre */
  scale: number;
  /** screen x of world x = 0 */
  ox: number;
  /** screen y of the datum (y = 0) */
  oy: number;
}

export const toScreen = (c: Camera, v: Vec): Vec => ({ x: c.ox + v.x * c.scale, y: c.oy + v.y * c.scale });
export const toWorld = (c: Camera, x: number, y: number): Vec => ({ x: (x - c.ox) / c.scale, y: (y - c.oy) / c.scale });

const pathPoly = (ctx: CanvasRenderingContext2D, c: Camera, p: Vec[]): void => {
  ctx.beginPath();
  p.forEach((v, i) => {
    const s = toScreen(c, v);
    if (i === 0) ctx.moveTo(s.x, s.y);
    else ctx.lineTo(s.x, s.y);
  });
  ctx.closePath();
};

/* ───────── sheet: paper, grid, ruler ───────── */

export const drawSheet = (ctx: CanvasRenderingContext2D, c: Camera, w: number, h: number): void => {
  ctx.fillStyle = PAPER;
  ctx.fillRect(0, 0, w, h);

  // faint elevation guides, one per metre
  const top = Math.floor(-(c.oy / c.scale));
  const bottom = Math.ceil((h - c.oy) / c.scale);
  ctx.lineWidth = 1;
  for (let m = Math.max(0, -bottom); m <= -top + 1; m++) {
    const y = Math.round(c.oy - m * c.scale) + 0.5;
    ctx.strokeStyle = m % 5 === 0 ? 'rgba(221,215,204,0.9)' : 'rgba(221,215,204,0.45)';
    ctx.setLineDash(m % 5 === 0 ? [] : [2, 6]);
    ctx.beginPath();
    ctx.moveTo(34, y);
    ctx.lineTo(w, y);
    ctx.stroke();
  }
  ctx.setLineDash([]);
};

export const drawRuler = (ctx: CanvasRenderingContext2D, c: Camera, h: number): void => {
  ctx.fillStyle = PAPER;
  ctx.fillRect(0, 0, 33, h);
  ctx.strokeStyle = RULE;
  ctx.lineWidth = 1;
  ctx.beginPath();
  ctx.moveTo(33.5, 0);
  ctx.lineTo(33.5, h);
  ctx.stroke();
  ctx.font = `500 9.5px ${MONO}`;
  ctx.textAlign = 'right';
  ctx.textBaseline = 'middle';
  const maxM = Math.ceil(c.oy / c.scale) + 1;
  for (let m = 0; m <= maxM; m++) {
    const y = Math.round(c.oy - m * c.scale) + 0.5;
    if (y < -10 || y > h + 10) continue;
    const major = m % 5 === 0;
    ctx.strokeStyle = major ? '#C9C1B2' : RULE;
    ctx.beginPath();
    ctx.moveTo(major ? 22 : 27, y);
    ctx.lineTo(33, y);
    ctx.stroke();
    // half-metre tick
    const yh = Math.round(c.oy - (m + 0.5) * c.scale) + 0.5;
    ctx.beginPath();
    ctx.moveTo(30, yh);
    ctx.lineTo(33, yh);
    ctx.stroke();
    if (m > 0 && (c.scale > 16 || m % 2 === 0)) {
      ctx.fillStyle = major ? '#7D7566' : RULE_TEXT;
      ctx.fillText(`${m}m`, major ? 20 : 25, y);
    }
  }
};

/** The datum: ground line with an elevation marker, and the void fading below it. */
export const drawDatum = (ctx: CanvasRenderingContext2D, c: Camera, w: number, h: number): void => {
  const y = Math.round(c.oy) + 0.5;
  // fade foundations into the void below the datum
  const g = ctx.createLinearGradient(0, c.oy, 0, c.oy + 4 * c.scale);
  g.addColorStop(0, 'rgba(244,241,234,0)');
  g.addColorStop(1, 'rgba(244,241,234,1)');
  ctx.fillStyle = g;
  ctx.fillRect(34, c.oy, w, Math.max(0, h - c.oy));
  ctx.strokeStyle = 'rgba(30,30,30,0.35)';
  ctx.setLineDash([8, 4, 2, 4]);
  ctx.lineWidth = 1;
  ctx.beginPath();
  ctx.moveTo(34, y);
  ctx.lineTo(w, y);
  ctx.stroke();
  ctx.setLineDash([]);
  // elevation marker
  const mx = w - 58;
  ctx.fillStyle = INK;
  ctx.beginPath();
  ctx.moveTo(mx - 5, y - 8);
  ctx.lineTo(mx + 5, y - 8);
  ctx.lineTo(mx, y);
  ctx.closePath();
  ctx.fill();
  ctx.font = `500 9.5px ${MONO}`;
  ctx.textAlign = 'left';
  ctx.textBaseline = 'alphabetic';
  ctx.fillText('±0.00', mx + 8, y - 2);
};

/** A labelled horizontal reference line (par, record, peak) at a height. */
export const drawLevel = (
  ctx: CanvasRenderingContext2D,
  c: Camera,
  w: number,
  height: number,
  label: string,
  color: string,
  opts: { dash?: number[]; strong?: boolean } = {},
): void => {
  const y = Math.round(c.oy - height * c.scale) + 0.5;
  ctx.strokeStyle = color;
  ctx.globalAlpha = opts.strong ? 0.9 : 0.55;
  ctx.lineWidth = 1;
  ctx.setLineDash(opts.dash ?? [4, 4]);
  ctx.beginPath();
  ctx.moveTo(34, y);
  ctx.lineTo(w - 6, y);
  ctx.stroke();
  ctx.setLineDash([]);
  ctx.globalAlpha = 1;
  ctx.font = `${opts.strong ? 600 : 500} 10px ${MONO}`;
  const tw = ctx.measureText(label).width;
  const x = w - 10 - tw;
  ctx.fillStyle = PAPER;
  ctx.fillRect(x - 4, y - 7, tw + 8, 14);
  ctx.fillStyle = color;
  ctx.textAlign = 'left';
  ctx.textBaseline = 'middle';
  ctx.fillText(label, x, y + 0.5);
};

/* ───────── foundation ───────── */

const hatch = (ctx: CanvasRenderingContext2D, c: Camera, verts: Vec[], color: string, gap = 7): void => {
  ctx.save();
  pathPoly(ctx, c, verts);
  ctx.clip();
  const xs = verts.map((v) => toScreen(c, v));
  const minX = Math.min(...xs.map((p) => p.x));
  const maxX = Math.max(...xs.map((p) => p.x));
  const minY = Math.min(...xs.map((p) => p.y));
  const maxY = Math.max(...xs.map((p) => p.y));
  ctx.strokeStyle = color;
  ctx.lineWidth = 1;
  ctx.beginPath();
  for (let x = minX - (maxY - minY); x < maxX; x += gap) {
    ctx.moveTo(x, maxY);
    ctx.lineTo(x + (maxY - minY), minY);
  }
  ctx.stroke();
  ctx.restore();
};

export interface SeesawPose {
  x: number;
  y: number;
  a: number;
  w: number;
  h: number;
}

export const drawFoundation = (ctx: CanvasRenderingContext2D, c: Camera, bp: Blueprint, seesaws: SeesawPose[]): void => {
  const statics = bp.foundation.filter((f) => f.kind === 'static');
  // pass 1: thick outline, pass 2: fill (hides seams between touching parts), pass 3: hatch
  ctx.lineJoin = 'round';
  ctx.strokeStyle = INK;
  ctx.lineWidth = 3;
  for (const f of statics) {
    pathPoly(ctx, c, f.verts);
    ctx.stroke();
  }
  ctx.fillStyle = SAGE;
  for (const f of statics) {
    pathPoly(ctx, c, f.verts);
    ctx.fill();
  }
  for (const f of statics) hatch(ctx, c, f.verts, 'rgba(30,30,30,0.16)');
  // top-light: a pale line along the upward-facing edges
  ctx.strokeStyle = 'rgba(244,241,234,0.35)';
  ctx.lineWidth = 1.5;
  for (const f of statics) {
    const v = f.verts;
    for (let i = 0; i < v.length; i++) {
      const a = v[i]!;
      const b = v[(i + 1) % v.length]!;
      const nx = b.y - a.y;
      const ny = -(b.x - a.x);
      // outward normal pointing up-ish (screen) for clockwise winding is ny < 0; check both
      const up = Math.abs(ny) > Math.abs(nx) && a.y < FOOT - 1 && b.y < FOOT - 1;
      if (!up) continue;
      const mid = toScreen(c, { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 });
      const sa = toScreen(c, a);
      const sb = toScreen(c, b);
      const isTop = mid.y <= Math.min(...v.map((p) => toScreen(c, p).y)) + 1.5;
      if (!isTop) continue;
      ctx.beginPath();
      ctx.moveTo(sa.x, sa.y + 2.5);
      ctx.lineTo(sb.x, sb.y + 2.5);
      ctx.stroke();
    }
  }
  for (const s of seesaws) {
    const verts = rectVerts(s.x, s.y, s.w, s.h, s.a);
    pathPoly(ctx, c, verts);
    ctx.fillStyle = SAGE_LIGHT;
    ctx.fill();
    hatch(ctx, c, verts, 'rgba(30,30,30,0.14)', 5);
    pathPoly(ctx, c, verts);
    ctx.strokeStyle = INK;
    ctx.lineWidth = 1.5;
    ctx.stroke();
    // the pin
    const pin = toScreen(c, { x: s.x + rotate({ x: 0, y: s.h / 2 }, s.a).x, y: s.y + rotate({ x: 0, y: s.h / 2 }, s.a).y });
    ctx.fillStyle = PAPER;
    ctx.beginPath();
    ctx.arc(pin.x, pin.y, 3.5, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();
  }
};

const rectVerts = (cx: number, cy: number, w: number, h: number, a: number): Vec[] =>
  [
    { x: -w / 2, y: -h / 2 },
    { x: w / 2, y: -h / 2 },
    { x: w / 2, y: h / 2 },
    { x: -w / 2, y: h / 2 },
  ].map((v) => {
    const r = rotate(v, a);
    return { x: r.x + cx, y: r.y + cy };
  });

/* ───────── blocks ───────── */

export interface BlockPose {
  s: ShapeId;
  m: MaterialId;
  x: number;
  y: number;
  a: number;
}

/** Texture strokes along each part's long axis, by material. */
const texture = (ctx: CanvasRenderingContext2D, c: Camera, part: Vec[], m: MaterialId): void => {
  const mat = MATERIALS[m];
  // find the longest edge to orient grain
  let best = 0;
  let dir = { x: 1, y: 0 };
  for (let i = 0; i < part.length; i++) {
    const a = part[i]!;
    const b = part[(i + 1) % part.length]!;
    const L = Math.hypot(b.x - a.x, b.y - a.y);
    if (L > best) {
      best = L;
      dir = { x: (b.x - a.x) / L, y: (b.y - a.y) / L };
    }
  }
  const cx = part.reduce((s, v) => s + v.x, 0) / part.length;
  const cy = part.reduce((s, v) => s + v.y, 0) / part.length;
  const nrm = { x: -dir.y, y: dir.x };
  ctx.save();
  pathPoly(ctx, c, part);
  ctx.clip();
  ctx.lineWidth = 1;
  if (m === 'oak') {
    ctx.strokeStyle = mat.dark;
    ctx.globalAlpha = 0.45;
    for (const off of [-0.16, 0.05, 0.2]) {
      ctx.beginPath();
      for (let t = -best; t <= best; t += 0.25) {
        const wob = Math.sin(t * 2.1 + off * 9) * 0.03;
        const p = toScreen(c, { x: cx + dir.x * t + nrm.x * (off + wob), y: cy + dir.y * t + nrm.y * (off + wob) });
        if (t === -best) ctx.moveTo(p.x, p.y);
        else ctx.lineTo(p.x, p.y);
      }
      ctx.stroke();
    }
  } else if (m === 'brass') {
    ctx.strokeStyle = mat.light;
    ctx.globalAlpha = 0.9;
    ctx.lineWidth = Math.max(1.5, c.scale * 0.1);
    const a = toScreen(c, { x: cx - dir.x * best + nrm.x * -0.18, y: cy - dir.y * best + nrm.y * -0.18 });
    const b = toScreen(c, { x: cx + dir.x * best + nrm.x * -0.18, y: cy + dir.y * best + nrm.y * -0.18 });
    ctx.beginPath();
    ctx.moveTo(a.x, a.y);
    ctx.lineTo(b.x, b.y);
    ctx.stroke();
  } else if (m === 'slate') {
    ctx.strokeStyle = mat.light;
    ctx.globalAlpha = 0.5;
    for (const off of [-0.12, 0.14]) {
      const a = toScreen(c, { x: cx - dir.x * best + nrm.x * off, y: cy - dir.y * best + nrm.y * off });
      const b = toScreen(c, { x: cx + dir.x * best + nrm.x * off, y: cy + dir.y * best + nrm.y * off });
      ctx.beginPath();
      ctx.moveTo(a.x, a.y);
      ctx.lineTo(b.x, b.y);
      ctx.stroke();
    }
  } else {
    ctx.fillStyle = mat.dark;
    ctx.globalAlpha = 0.45;
    for (let t = -best; t <= best; t += 0.45) {
      for (const off of [-0.12, 0.12]) {
        const p = toScreen(c, { x: cx + dir.x * (t + (off > 0 ? 0.22 : 0)) + nrm.x * off, y: cy + dir.y * (t + (off > 0 ? 0.22 : 0)) + nrm.y * off });
        ctx.beginPath();
        ctx.arc(p.x, p.y, Math.max(0.8, c.scale * 0.035), 0, Math.PI * 2);
        ctx.fill();
      }
    }
  }
  ctx.restore();
};

export const drawBlock = (ctx: CanvasRenderingContext2D, c: Camera, b: BlockPose, opts: { alpha?: number; flash?: number } = {}): void => {
  const parts = worldParts(b);
  const mat = MATERIALS[b.m];
  ctx.globalAlpha = opts.alpha ?? 1;
  ctx.lineJoin = 'round';
  ctx.strokeStyle = INK;
  ctx.lineWidth = 3;
  for (const p of parts) {
    pathPoly(ctx, c, p);
    ctx.stroke();
  }
  ctx.fillStyle = mat.fill;
  for (const p of parts) {
    pathPoly(ctx, c, p);
    ctx.fill();
  }
  for (const p of parts) texture(ctx, c, p, b.m);
  if (opts.flash) {
    ctx.globalAlpha = opts.flash;
    ctx.fillStyle = PAPER;
    for (const p of parts) {
      pathPoly(ctx, c, p);
      ctx.fill();
    }
  }
  ctx.globalAlpha = 1;
};

/** The #1 record as a translucent blueprint behind the player's tower. */
export const drawSilhouette = (ctx: CanvasRenderingContext2D, c: Camera, blocks: readonly PlacedBlock[]): void => {
  if (!blocks.length) return;
  ctx.fillStyle = 'rgba(61, 64, 91, 0.16)';
  for (const b of blocks) for (const p of worldParts(b)) {
    pathPoly(ctx, c, p);
    ctx.fill();
  }
  ctx.strokeStyle = 'rgba(61, 64, 91, 0.6)';
  ctx.lineWidth = 1.2;
  ctx.setLineDash([4, 3]);
  for (const b of blocks) for (const p of worldParts(b)) {
    pathPoly(ctx, c, p);
    ctx.stroke();
  }
  ctx.setLineDash([]);
};

/** Held block: plumb line from its centre of mass to the surface it would land on. */
export const drawPlumb = (ctx: CanvasRenderingContext2D, c: Camera, com: Vec, landY: number | null, h: number): void => {
  const top = toScreen(c, com);
  const bottomY = landY === null ? h : toScreen(c, { x: com.x, y: landY }).y;
  ctx.strokeStyle = 'rgba(30,30,30,0.5)';
  ctx.lineWidth = 1;
  ctx.setLineDash([3, 4]);
  ctx.beginPath();
  ctx.moveTo(Math.round(top.x) + 0.5, top.y);
  ctx.lineTo(Math.round(top.x) + 0.5, bottomY - 7);
  ctx.stroke();
  ctx.setLineDash([]);
  if (landY !== null) {
    // the bob
    ctx.fillStyle = BRASS;
    ctx.strokeStyle = INK;
    ctx.lineWidth = 1.2;
    ctx.beginPath();
    ctx.moveTo(top.x, bottomY);
    ctx.lineTo(top.x - 4, bottomY - 7);
    ctx.lineTo(top.x, bottomY - 10);
    ctx.lineTo(top.x + 4, bottomY - 7);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();
  }
  // centre-of-mass mark
  ctx.strokeStyle = INK;
  ctx.fillStyle = PAPER;
  ctx.lineWidth = 1.2;
  ctx.beginPath();
  ctx.arc(top.x, top.y, 4, 0, Math.PI * 2);
  ctx.fill();
  ctx.stroke();
  ctx.fillStyle = INK;
  ctx.beginPath();
  ctx.moveTo(top.x, top.y);
  ctx.arc(top.x, top.y, 4, -Math.PI / 2, 0);
  ctx.closePath();
  ctx.fill();
  ctx.beginPath();
  ctx.moveTo(top.x, top.y);
  ctx.arc(top.x, top.y, 4, Math.PI / 2, Math.PI);
  ctx.closePath();
  ctx.fill();
};

/* ───────── particles ───────── */

export interface Puff {
  x: number;
  y: number;
  vx: number;
  vy: number;
  r: number;
  life: number;
  max: number;
}

export const drawPuffs = (ctx: CanvasRenderingContext2D, c: Camera, puffs: Puff[]): void => {
  ctx.lineWidth = 1;
  for (const p of puffs) {
    const t = p.life / p.max;
    const s = toScreen(c, p);
    const r = p.r * c.scale * (0.6 + (1 - t) * 0.9);
    ctx.globalAlpha = t * 0.85;
    ctx.fillStyle = '#E7E0D2';
    ctx.strokeStyle = 'rgba(30,30,30,0.45)';
    ctx.beginPath();
    ctx.arc(s.x, s.y, r, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();
  }
  ctx.globalAlpha = 1;
};

/** Mini outline of a shape for the queue preview (SVG path, unit box). */
export const shapePath = (s: ShapeId, size: number): { d: string; w: number; h: number } => {
  const parts = SHAPES[s].parts;
  let minX = Infinity;
  let minY = Infinity;
  let maxX = -Infinity;
  let maxY = -Infinity;
  for (const p of parts) for (const v of p) {
    minX = Math.min(minX, v.x);
    maxX = Math.max(maxX, v.x);
    minY = Math.min(minY, v.y);
    maxY = Math.max(maxY, v.y);
  }
  const k = size / Math.max(maxX - minX, maxY - minY);
  const d = parts
    .map((p) => p.map((v, i) => `${i ? 'L' : 'M'}${((v.x - minX) * k).toFixed(1)} ${((v.y - minY) * k).toFixed(1)}`).join(' ') + 'Z')
    .join(' ');
  return { d, w: (maxX - minX) * k, h: (maxY - minY) * k };
};
