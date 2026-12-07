// A zoomable, pannable view of the scene. Draw callbacks work in scene pixels.
// Touch: one finger = the current tool (or pan), two fingers = pinch zoom + pan.
// Mouse: left = tool, right/middle drag = pan, wheel = zoom.
import { SCENE_H, SCENE_W } from "../shared/figure";

export const MAX_ZOOM = 6;

export class Viewport {
  constructor(canvas, opts) {
    this.canvas = canvas;
    this.o = opts; // { draw(ctx, vp), onTap?(x,y), onDragStart?(x,y) -> bool, onDragMove?(x,y), onDragEnd?(), onDragCancel?(), onHover?(x,y), onZoom?() }
    this.zoom = 1;
    this.cx = SCENE_W / 2;
    this.cy = SCENE_H / 2;
    this.panOnly = false;
    this.pointers = new Map();
    this.g = null; // current gesture
    this.dirty = true;
    this.dead = false;
    const ro = new ResizeObserver(() => this.resize());
    ro.observe(canvas);
    this.ro = ro;
    canvas.addEventListener("pointerdown", (e) => this.down(e));
    canvas.addEventListener("pointermove", (e) => this.move(e));
    canvas.addEventListener("pointerup", (e) => this.up(e));
    canvas.addEventListener("pointercancel", (e) => this.up(e, true));
    canvas.addEventListener("pointerleave", () => this.o.onHover?.(null, null));
    canvas.addEventListener("contextmenu", (e) => e.preventDefault());
    canvas.addEventListener("wheel", (e) => {
      e.preventDefault();
      const [wx, wy] = this.toWorld(e.clientX, e.clientY);
      this.zoomAt(wx, wy, this.zoom * Math.exp(-e.deltaY * 0.0015));
    }, { passive: false });
    this.resize();
    const loop = () => {
      if (this.dead) return;
      if (this.dirty) { this.dirty = false; this.paint(); }
      requestAnimationFrame(loop);
    };
    requestAnimationFrame(loop);
  }

  destroy() { this.dead = true; this.ro.disconnect(); }
  invalidate() { this.dirty = true; }

  resize() {
    const r = this.canvas.getBoundingClientRect();
    const dpr = Math.min(window.devicePixelRatio || 1, 2.5);
    this.cssW = r.width || 1;
    this.cssH = r.height || 1;
    this.canvas.width = Math.round(this.cssW * dpr);
    this.canvas.height = Math.round(this.cssH * dpr);
    this.dpr = dpr;
    this.invalidate();
  }

  get scale() { return (this.cssW / SCENE_W) * this.zoom; }

  clamp() {
    this.zoom = Math.min(MAX_ZOOM, Math.max(1, this.zoom));
    const hw = this.cssW / 2 / this.scale, hh = this.cssH / 2 / this.scale;
    this.cx = Math.min(SCENE_W - hw, Math.max(hw, this.cx));
    this.cy = Math.min(SCENE_H - hh, Math.max(hh, this.cy));
    if (hw * 2 >= SCENE_W) this.cx = SCENE_W / 2;
    if (hh * 2 >= SCENE_H) this.cy = SCENE_H / 2;
  }

  toWorld(clientX, clientY) {
    const r = this.canvas.getBoundingClientRect();
    const s = this.scale;
    return [(clientX - r.left - this.cssW / 2) / s + this.cx, (clientY - r.top - this.cssH / 2) / s + this.cy];
  }

  zoomAt(wx, wy, z) {
    const before = this.scale;
    this.zoom = Math.min(MAX_ZOOM, Math.max(1, z));
    const after = this.scale;
    // keep (wx, wy) under the same screen point
    this.cx = wx - (wx - this.cx) * (before / after);
    this.cy = wy - (wy - this.cy) * (before / after);
    this.clamp();
    this.invalidate();
    this.o.onZoom?.();
  }

  zoomBy(f) { this.zoomAt(this.cx, this.cy, this.zoom * f); }
  fit() { this.zoom = 1; this.cx = SCENE_W / 2; this.cy = SCENE_H / 2; this.invalidate(); this.o.onZoom?.(); }
  focus(wx, wy, z) { this.zoom = z; this.cx = wx; this.cy = wy; this.clamp(); this.invalidate(); this.o.onZoom?.(); }

  paint() {
    const ctx = this.canvas.getContext("2d");
    const s = this.scale * this.dpr;
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.fillStyle = "#111";
    ctx.fillRect(0, 0, this.canvas.width, this.canvas.height);
    ctx.setTransform(s, 0, 0, s, this.canvas.width / 2 - this.cx * s, this.canvas.height / 2 - this.cy * s);
    ctx.imageSmoothingEnabled = true;
    ctx.imageSmoothingQuality = "high";
    this.o.draw(ctx, this);
  }

  down(e) {
    this.canvas.setPointerCapture?.(e.pointerId);
    this.pointers.set(e.pointerId, { x: e.clientX, y: e.clientY });
    if (this.pointers.size === 2) {
      if (this.g?.kind === "tool") this.o.onDragCancel?.();
      const [a, b] = [...this.pointers.values()];
      this.g = { kind: "pinch", d: Math.hypot(a.x - b.x, a.y - b.y), mid: [(a.x + b.x) / 2, (a.y + b.y) / 2], zoom: this.zoom, c: [this.cx, this.cy] };
      return;
    }
    if (this.pointers.size > 2) return;
    const pan = e.button === 1 || e.button === 2 || this.panOnly;
    const [wx, wy] = this.toWorld(e.clientX, e.clientY);
    if (!pan && this.o.onDragStart?.(wx, wy)) {
      this.g = { kind: "tool" };
      return;
    }
    this.g = { kind: pan ? "pan" : "maybe", sx: e.clientX, sy: e.clientY, c: [this.cx, this.cy] };
  }

  move(e) {
    const p = this.pointers.get(e.pointerId);
    if (!p) {
      if (e.pointerType === "mouse") { const [wx, wy] = this.toWorld(e.clientX, e.clientY); this.o.onHover?.(wx, wy); }
      return;
    }
    p.x = e.clientX; p.y = e.clientY;
    const g = this.g;
    if (!g) return;
    if (g.kind === "pinch" && this.pointers.size >= 2) {
      const [a, b] = [...this.pointers.values()];
      const d = Math.hypot(a.x - b.x, a.y - b.y);
      const mid = [(a.x + b.x) / 2, (a.y + b.y) / 2];
      this.zoom = Math.min(MAX_ZOOM, Math.max(1, g.zoom * (d / (g.d || 1))));
      const s = this.scale;
      this.cx = g.c[0] - (mid[0] - g.mid[0]) / s;
      this.cy = g.c[1] - (mid[1] - g.mid[1]) / s;
      this.clamp();
      this.invalidate();
      this.o.onZoom?.();
      return;
    }
    const [wx, wy] = this.toWorld(e.clientX, e.clientY);
    if (e.pointerType === "mouse") this.o.onHover?.(wx, wy);
    if (g.kind === "tool") { this.o.onDragMove?.(wx, wy); return; }
    if (g.kind === "maybe" && Math.hypot(e.clientX - g.sx, e.clientY - g.sy) > 7) g.kind = "pan";
    if (g.kind === "pan") {
      const s = this.scale;
      this.cx = g.c[0] - (e.clientX - g.sx) / s;
      this.cy = g.c[1] - (e.clientY - g.sy) / s;
      this.clamp();
      this.invalidate();
    }
  }

  up(e, cancelled = false) {
    if (!this.pointers.has(e.pointerId)) return;
    this.pointers.delete(e.pointerId);
    const g = this.g;
    if (g?.kind === "pinch") {
      if (this.pointers.size === 0) this.g = null;
      else this.g = { kind: "dead" }; // lifting one finger of a pinch shouldn't fire the tool
      return;
    }
    if (this.pointers.size) return;
    this.g = null;
    if (!g) return;
    if (g.kind === "tool") { cancelled ? this.o.onDragCancel?.() : this.o.onDragEnd?.(); return; }
    if (g.kind === "maybe" && !cancelled) {
      const [wx, wy] = this.toWorld(e.clientX, e.clientY);
      this.o.onTap?.(wx, wy);
    }
  }
}

/** Loads an image once. */
const imgCache = new Map();
export function loadImage(src) {
  if (!imgCache.has(src)) {
    imgCache.set(src, new Promise((resolve, reject) => {
      const img = new Image();
      img.onload = () => resolve(img);
      img.onerror = reject;
      img.src = src;
    }));
  }
  return imgCache.get(src);
}
