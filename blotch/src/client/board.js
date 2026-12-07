// Canvas rendering and the interactive board (arrange + draw).
import {
  BOARD, EDGE, INK_LIMIT, MIN_STROKE, placed, place, radius, strokeLength, inkUsed, trimInk,
} from "../shared/game";

export const PAPER = "#fffdf7";
export const INK = "#1f2233";
const STROKE_W = 12;
const SQUIG_W = 10;
const RING_PAD = 16;
const KNOB_OFF = 48;
const KNOB_R = 24;
const NOTCH = Math.PI / 12;
const GRAB = 34;
const REPLAY_MS = 3500;

function strokePath(ctx, s, w) {
  if (s.length <= 2) {
    ctx.beginPath();
    ctx.arc(s[0], s[1], w / 2, 0, Math.PI * 2);
    ctx.fill();
    return;
  }
  ctx.beginPath();
  ctx.moveTo(s[0], s[1]);
  for (let i = 2; i < s.length - 2; i += 2) {
    ctx.quadraticCurveTo(s[i], s[i + 1], (s[i] + s[i + 2]) / 2, (s[i + 1] + s[i + 3]) / 2);
  }
  ctx.lineTo(s[s.length - 2], s[s.length - 1]);
  ctx.stroke();
}

function line(ctx, pts) {
  ctx.beginPath();
  ctx.moveTo(pts[0].x, pts[0].y);
  for (const p of pts.slice(1)) ctx.lineTo(p.x, p.y);
  ctx.stroke();
}

export function knobAt(sq, at) {
  return place({ x: 0, y: -(radius(sq) + KNOB_OFF) }, at);
}

export function render(ctx, { squiggles, placements, strokes, inkLimit, selected = -1, hovered = -1, paper = PAPER }) {
  const k = ctx.canvas.width / BOARD;
  ctx.save();
  ctx.setTransform(1, 0, 0, 1, 0, 0);
  ctx.fillStyle = paper;
  ctx.fillRect(0, 0, ctx.canvas.width, ctx.canvas.height);
  ctx.scale(k, k);
  ctx.lineCap = "round";
  ctx.lineJoin = "round";
  const sw = Math.max(STROKE_W, 2.2 / k);
  const qw = Math.max(SQUIG_W, 3 / k);
  ctx.strokeStyle = INK;
  ctx.fillStyle = INK;
  ctx.lineWidth = sw;
  for (const s of inkLimit === undefined ? strokes : trimInk(strokes, inkLimit)) strokePath(ctx, s, sw);

  squiggles.forEach((sq, i) => {
    const pts = placed(sq, placements[i]);
    if (i === hovered && i !== selected) {
      ctx.strokeStyle = sq.color;
      ctx.globalAlpha = 0.12;
      ctx.lineWidth = qw + 14;
      line(ctx, pts);
      ctx.globalAlpha = 1;
    }
    ctx.strokeStyle = sq.color;
    ctx.lineWidth = qw;
    line(ctx, pts);
  });

  if (selected >= 0) {
    const sq = squiggles[selected], at = placements[selected], knob = knobAt(sq, at);
    ctx.strokeStyle = sq.color;
    ctx.globalAlpha = 0.5;
    ctx.lineWidth = 4;
    ctx.setLineDash([12, 12]);
    ctx.beginPath();
    ctx.arc(at.x, at.y, radius(sq) + RING_PAD, 0, Math.PI * 2);
    ctx.stroke();
    ctx.setLineDash([]);
    ctx.beginPath();
    ctx.moveTo(at.x, at.y);
    ctx.lineTo(knob.x, knob.y);
    ctx.stroke();
    ctx.globalAlpha = 1;
    ctx.fillStyle = "#fff";
    ctx.lineWidth = 5;
    ctx.beginPath();
    ctx.arc(knob.x, knob.y, KNOB_R, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();
    // Two curved arrows: "spin me".
    ctx.lineWidth = 4;
    for (const a0 of [-Math.PI * 0.85, Math.PI * 0.15]) {
      ctx.beginPath();
      ctx.arc(knob.x, knob.y, 11, a0, a0 + Math.PI * 0.6);
      ctx.stroke();
      const a = a0 + Math.PI * 0.6;
      const tip = { x: knob.x + Math.cos(a) * 11, y: knob.y + Math.sin(a) * 11 };
      const t = { x: -Math.sin(a), y: Math.cos(a) };
      const n = { x: Math.cos(a), y: Math.sin(a) };
      ctx.fillStyle = sq.color;
      ctx.beginPath();
      ctx.moveTo(tip.x + t.x * 6, tip.y + t.y * 6);
      ctx.lineTo(tip.x - t.x * 2 + n.x * 5, tip.y - t.y * 2 + n.y * 5);
      ctx.lineTo(tip.x - t.x * 2 - n.x * 5, tip.y - t.y * 2 - n.y * 5);
      ctx.closePath();
      ctx.fill();
    }
  }
  ctx.restore();
}

// Gives the canvas a square backing buffer matching its on-screen size. Before layout
// (size 0, e.g. a feed card that hasn't been shown yet) it falls back to full board
// resolution, so it never keeps the browser's default 300x150 buffer, which crops the
// bottom of the board and gets stretched blurry. At least 2x so posts that Reddit
// scales up stay sharp.
export function sizeCanvas(canvas) {
  const r = canvas.getBoundingClientRect();
  const css = Math.max(r.width, r.height);
  const scale = Math.min(Math.max(window.devicePixelRatio || 1, 2), 3);
  const px = css > 0 ? Math.round(css * scale) : BOARD;
  if (canvas.width !== px || canvas.height !== px) {
    canvas.width = px;
    canvas.height = px;
  }
}

// Plays a drawing back as a timelapse once it scrolls into view.
export function mountReplay(canvas, squiggles, drawing, { timelapse = true, delay = 0 } = {}) {
  let raf = 0;
  const data = { squiggles, placements: drawing.placements, strokes: drawing.strokes };
  const total = inkUsed(drawing.strokes);
  const play = () => {
    cancelAnimationFrame(raf);
    sizeCanvas(canvas);
    const ctx = canvas.getContext("2d");
    if (!timelapse || matchMedia("(prefers-reduced-motion: reduce)").matches) return render(ctx, data);
    render(ctx, { ...data, inkLimit: 0 });
    const start = performance.now() + delay;
    const tick = (now) => {
      const t = Math.max(0, Math.min(1, (now - start) / REPLAY_MS));
      render(ctx, { ...data, inkLimit: total * t });
      if (t < 1) raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
  };
  const io = new IntersectionObserver((entries) => {
    if (entries.some((e) => e.isIntersecting)) {
      io.disconnect();
      play();
    }
  });
  requestAnimationFrame(() => {
    sizeCanvas(canvas);
    render(canvas.getContext("2d"), { ...data, inkLimit: timelapse ? 0 : undefined });
    io.observe(canvas);
  });
  return { replay: play };
}

function distToSeg(p, a, b) {
  const dx = b.x - a.x, dy = b.y - a.y, len = dx * dx + dy * dy;
  let t = len === 0 ? 0 : ((p.x - a.x) * dx + (p.y - a.y) * dy) / len;
  t = Math.max(0, Math.min(1, t));
  return Math.hypot(p.x - (a.x + t * dx), p.y - (a.y + t * dy));
}
function distToLine(p, pts) {
  let d = Infinity;
  for (let i = 1; i < pts.length; i++) d = Math.min(d, distToSeg(p, pts[i - 1], pts[i]));
  return d;
}

// Keeps a squiggle fully on the board.
export function keepIn(sq, at) {
  const pts = placed(sq, at);
  const xs = pts.map((p) => p.x), ys = pts.map((p) => p.y);
  let dx = 0, dy = 0;
  const [x0, x1, y0, y1] = [Math.min(...xs), Math.max(...xs), Math.min(...ys), Math.max(...ys)];
  if (x0 < EDGE) dx = EDGE - x0; else if (x1 > BOARD - EDGE) dx = BOARD - EDGE - x1;
  if (y0 < EDGE) dy = EDGE - y0; else if (y1 > BOARD - EDGE) dy = BOARD - EDGE - y1;
  return { ...at, x: at.x + dx, y: at.y + dy };
}

export function scatter(squiggles, r = Math.random) {
  for (let attempt = 0; attempt < 60; attempt++) {
    const out = [];
    let ok = true;
    for (const sq of squiggles) {
      const rad = radius(sq);
      let found = null;
      for (let t = 0; t < 40 && !found; t++) {
        const cand = keepIn(sq, {
          x: rad + EDGE + r() * (BOARD - 2 * (rad + EDGE)),
          y: rad + EDGE + r() * (BOARD - 2 * (rad + EDGE)),
          rot: Math.round(((r() * 2 - 1) * Math.PI) / NOTCH) * NOTCH,
        });
        const clear = out.every((o, j) => Math.hypot(o.x - cand.x, o.y - cand.y) > rad + radius(squiggles[j]) + 30 - attempt * 2);
        if (clear) found = cand;
      }
      if (!found) { ok = false; break; }
      out.push(found);
    }
    if (ok) return out;
  }
  return null;
}

// Interactive board. mode: "arrange" | "draw".
export class Board {
  constructor(canvas, { squiggles, placements, strokes, mode, onChange }) {
    this.canvas = canvas;
    this.ctx = canvas.getContext("2d");
    this.squiggles = squiggles;
    this.placements = placements.map((p) => ({ ...p }));
    this.strokes = strokes.map((s) => s.slice());
    this.mode = mode;
    this.onChange = onChange;
    this.selected = -1;
    this.hovered = -1;
    this.gesture = null;
    this.live = null;
    this.ro = new ResizeObserver(() => { sizeCanvas(canvas); this.draw(); });
    this.ro.observe(canvas);
    canvas.addEventListener("pointerdown", (e) => this.down(e));
    canvas.addEventListener("pointermove", (e) => this.move(e));
    canvas.addEventListener("pointerup", (e) => this.up(e));
    canvas.addEventListener("pointercancel", (e) => this.up(e));
    canvas.addEventListener("pointerleave", () => { if (!this.gesture) { this.hovered = -1; this.draw(); } });
    sizeCanvas(canvas);
    this.draw();
  }

  destroy() { this.ro.disconnect(); }

  setMode(mode) {
    this.mode = mode;
    this.selected = -1;
    this.hovered = -1;
    this.canvas.dataset.mode = mode;
    this.draw();
  }

  get inkLeft() {
    const live = this.live ? Math.max(strokeLength(this.live), MIN_STROKE) : 0;
    return Math.max(0, INK_LIMIT - inkUsed(this.strokes) - live);
  }

  point(e) {
    const r = this.canvas.getBoundingClientRect();
    const clamp = (v) => Math.max(0, Math.min(BOARD, v));
    return { x: clamp(((e.clientX - r.left) / r.width) * BOARD), y: clamp(((e.clientY - r.top) / r.height) * BOARD) };
  }

  hit(p) {
    if (this.selected >= 0) {
      const knob = knobAt(this.squiggles[this.selected], this.placements[this.selected]);
      if (Math.hypot(p.x - knob.x, p.y - knob.y) < KNOB_R + 18) return { kind: "knob", index: this.selected };
      const at = this.placements[this.selected];
      if (Math.hypot(p.x - at.x, p.y - at.y) < radius(this.squiggles[this.selected]) + RING_PAD) return { kind: "body", index: this.selected };
    }
    let best = -1, bestD = GRAB;
    this.squiggles.forEach((sq, i) => {
      const d = distToLine(p, placed(sq, this.placements[i]));
      if (d < bestD) { bestD = d; best = i; }
    });
    return best >= 0 ? { kind: "body", index: best } : null;
  }

  down(e) {
    if (this.gesture) {
      // Second finger: drop a just-started ink stroke (pinch, not a line).
      if (this.gesture.kind === "ink" && e.timeStamp - this.gesture.t0 < 250) { this.gesture = null; this.live = null; this.draw(); this.emit(); }
      return;
    }
    const p = this.point(e);
    this.canvas.setPointerCapture(e.pointerId);
    if (this.mode === "draw") {
      if (this.inkLeft < MIN_STROKE) return;
      this.live = [Math.round(p.x), Math.round(p.y)];
      this.gesture = { kind: "ink", t0: e.timeStamp, id: e.pointerId };
      this.draw();
      this.emit();
      return;
    }
    const h = this.hit(p);
    if (!h) { this.selected = -1; this.draw(); return; }
    this.selected = h.index;
    const at = this.placements[h.index];
    if (h.kind === "knob") {
      this.gesture = { kind: "rotate", id: e.pointerId, index: h.index, a0: Math.atan2(p.y - at.y, p.x - at.x), rot0: at.rot };
    } else {
      this.gesture = { kind: "drag", id: e.pointerId, index: h.index, dx: at.x - p.x, dy: at.y - p.y };
    }
    this.canvas.dataset.grab = "1";
    this.draw();
  }

  move(e) {
    const p = this.point(e);
    const g = this.gesture;
    if (!g) {
      if (this.mode === "arrange") {
        const h = this.hit(p);
        const idx = h ? h.index : -1;
        this.canvas.dataset.over = h ? h.kind : "";
        if (idx !== this.hovered) { this.hovered = idx; this.draw(); }
      }
      return;
    }
    if (e.pointerId !== g.id) return;
    if (g.kind === "ink") {
      const s = this.live;
      const lx = s[s.length - 2], ly = s[s.length - 1];
      const d = Math.hypot(p.x - lx, p.y - ly);
      if (d < 3) return;
      const room = INK_LIMIT - inkUsed(this.strokes) - strokeLength(s);
      if (room <= 0) return;
      if (d > room) {
        const k = room / d;
        s.push(Math.round(lx + (p.x - lx) * k), Math.round(ly + (p.y - ly) * k));
      } else {
        s.push(Math.round(p.x), Math.round(p.y));
      }
      this.draw();
      this.emit();
      return;
    }
    const sq = this.squiggles[g.index];
    const at = this.placements[g.index];
    if (g.kind === "drag") {
      this.placements[g.index] = keepIn(sq, { ...at, x: p.x + g.dx, y: p.y + g.dy });
    } else {
      const a = Math.atan2(p.y - at.y, p.x - at.x);
      const rot = Math.round((g.rot0 + a - g.a0) / NOTCH) * NOTCH;
      this.placements[g.index] = keepIn(sq, { ...at, rot });
    }
    this.draw();
  }

  up(e) {
    const g = this.gesture;
    if (!g || e.pointerId !== g.id) return;
    this.gesture = null;
    delete this.canvas.dataset.grab;
    if (g.kind === "ink" && this.live) {
      this.strokes.push(this.live);
      this.live = null;
      this.draw();
    }
    this.emit();
  }

  emit() { this.onChange?.(this); }

  reset(placements, strokes = []) {
    this.placements = placements.map((p) => ({ ...p }));
    this.strokes = strokes;
    this.live = null;
    this.selected = -1;
    this.draw();
    this.emit();
  }

  draw() {
    render(this.ctx, {
      squiggles: this.squiggles,
      placements: this.placements,
      strokes: this.live ? [...this.strokes, this.live] : this.strokes,
      selected: this.mode === "arrange" ? this.selected : -1,
      hovered: this.mode === "arrange" ? this.hovered : -1,
    });
  }
}
