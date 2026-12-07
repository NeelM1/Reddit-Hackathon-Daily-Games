import * as THREE from 'three';
import { ATLAS_H, ATLAS_W, FACES, FACE_NAMES, PaintJob } from '../../shared/paint';

/** Draws a paint job into a canvas. `scale` > 1 with `grid` adds Swervle-style pixel lines. */
export const drawPaint = (canvas: HTMLCanvasElement, job: PaintJob, scale = 1, grid = false): void => {
  if (canvas.width !== ATLAS_W * scale) canvas.width = ATLAS_W * scale;
  if (canvas.height !== ATLAS_H * scale) canvas.height = ATLAS_H * scale;
  const ctx = canvas.getContext('2d');
  if (!ctx) return;
  for (let y = 0; y < ATLAS_H; y++) {
    for (let x = 0; x < ATLAS_W; x++) {
      ctx.fillStyle = job.palette[job.pixels[y * ATLAS_W + x] ?? 0] ?? '#000000';
      ctx.fillRect(x * scale, y * scale, scale, scale);
    }
  }
  if (grid && scale >= 4) drawGrid(ctx, scale);
};

/** Redraws a single pixel (fast path while painting). */
export const drawPixel = (canvas: HTMLCanvasElement, job: PaintJob, x: number, y: number, scale: number, grid: boolean): void => {
  const ctx = canvas.getContext('2d');
  if (!ctx) return;
  ctx.fillStyle = job.get(x, y);
  ctx.fillRect(x * scale, y * scale, scale, scale);
  if (grid && scale >= 4) {
    ctx.strokeStyle = 'rgba(0,0,0,0.22)';
    ctx.lineWidth = 1;
    ctx.strokeRect(x * scale + 0.5, y * scale + 0.5, scale - 1, scale - 1);
  }
};

const drawGrid = (ctx: CanvasRenderingContext2D, scale: number): void => {
  ctx.strokeStyle = 'rgba(0,0,0,0.22)';
  ctx.lineWidth = 1;
  for (const name of FACE_NAMES) {
    const r = FACES[name];
    for (let y = r.y; y < r.y + r.h; y++) {
      for (let x = r.x; x < r.x + r.w; x++) ctx.strokeRect(x * scale + 0.5, y * scale + 0.5, scale - 1, scale - 1);
    }
  }
};

export const makeTexture = (canvas: HTMLCanvasElement): THREE.CanvasTexture => {
  const tex = new THREE.CanvasTexture(canvas);
  tex.flipY = false;
  tex.magFilter = THREE.NearestFilter;
  tex.minFilter = THREE.NearestFilter;
  tex.generateMipmaps = false;
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
};

const cache = new Map<string, { tex: THREE.CanvasTexture; users: number }>();

/** Shared texture for an encoded paint job (ghosts with identical paint share one). */
export const acquirePaintTexture = (paint: string): THREE.CanvasTexture => {
  const hit = cache.get(paint);
  if (hit) {
    hit.users++;
    return hit.tex;
  }
  const canvas = document.createElement('canvas');
  drawPaint(canvas, PaintJob.decode(paint) ?? PaintJob.solid('#ef4444'));
  const tex = makeTexture(canvas);
  cache.set(paint, { tex, users: 1 });
  return tex;
};

export const releasePaintTexture = (paint: string): void => {
  const hit = cache.get(paint);
  if (!hit) return;
  hit.users--;
  if (hit.users <= 0) {
    hit.tex.dispose();
    cache.delete(paint);
  }
};
