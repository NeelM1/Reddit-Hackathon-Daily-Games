/**
 * The live game: owns the Matter sim, input, camera and the frame loop. React reads a small
 * view snapshot through subscribe()/getView() and calls the verbs (start, rotate, drop, lockIn).
 */
import { foundationTop, type Blueprint } from '../../shared/blueprints';
import { CHECK_SECONDS, DROP_CLEARANCE, SETTLE_GRACE, SETTLE_SPEED, STEP_MS, Sim, quakeAt, type LiveBlock } from '../../shared/physics';
import { SHAPES, shapeBottom, type PlacedBlock } from '../../shared/shapes';
import { sfx } from './audio';
import {
  BRASS,
  INK,
  MONO,
  PAPER,
  SAGE_DARK,
  SLATE,
  TERRA,
  drawBlock,
  drawDatum,
  drawFoundation,
  drawLevel,
  drawPlumb,
  drawPuffs,
  drawRuler,
  drawSheet,
  drawSilhouette,
  toWorld,
  type Camera,
  type Puff,
  type SeesawPose,
} from './render';

export type Phase = 'idle' | 'build' | 'settle' | 'check' | 'locked' | 'failed';

export const BUILD_SECONDS = 60;
const ROT = (15 * Math.PI) / 180;
const X_LIMIT = 7.4;

export interface GameView {
  phase: Phase;
  peak: number;
  placed: number;
  total: number;
  /** Seconds left on the build clock. */
  timeLeft: number;
  /** Seconds left in the load test. */
  checkLeft: number;
  angleDeg: number;
  canDrop: boolean;
  canLock: boolean;
  failReason: string | null;
  lockedHeight: number | null;
  /** Index of the block in hand (= placed). */
  queueIndex: number;
}

export interface GameEvents {
  onLocked(blocks: PlacedBlock[], height: number): void;
  onFailed(reason: string): void;
}

interface Held {
  x: number;
  y: number;
  a: number;
  /** drawn position, eased toward x/y */
  dx: number;
  dy: number;
}

const easeOut = (t: number) => 1 - Math.pow(1 - Math.min(1, Math.max(0, t)), 3);

export class Game {
  private ctx: CanvasRenderingContext2D;
  private sim: Sim;
  private raf = 0;
  private last = 0;
  private acc = 0;
  private w = 0;
  private h = 0;
  private dpr = 1;
  private cam: Camera = { scale: 22, ox: 200, oy: 400 };
  private camReady = false;
  private phase: Phase = 'idle';
  private held: Held | null = null;
  private placed = 0;
  private timeLeft = BUILD_SECONDS;
  private settleT = 0;
  private checkT = 0;
  private nextTick = 0;
  private cooldown = 0;
  private failReason: string | null = null;
  private lockedHeight: number | null = null;
  private laserT = 0;
  private puffs: Puff[] = [];
  private flashes = new Map<number, number>();
  private bottomInset = 0;
  private record: { height: number; blocks: PlacedBlock[] } | null = null;
  private showSilhouette = false;
  private staticTower: PlacedBlock[] | null = null;
  private listeners = new Set<() => void>();
  private view: GameView;
  private viewKey = '';
  private pointer: { id: number; type: string; sx: number; sy: number; moved: boolean; offX: number; offY: number } | null = null;
  private lastLand: number | null = null;
  private ro: ResizeObserver;
  private destroyed = false;

  constructor(
    private canvas: HTMLCanvasElement,
    private bp: Blueprint,
    private events: GameEvents,
  ) {
    const ctx = canvas.getContext('2d');
    if (!ctx) throw new Error('no 2d context');
    this.ctx = ctx;
    this.sim = this.makeSim();
    this.view = this.buildView();
    this.ro = new ResizeObserver(() => this.resize());
    this.ro.observe(canvas);
    this.resize();
    this.bindInput();
    this.last = performance.now();
    this.raf = requestAnimationFrame(this.frame);
  }

  /* ───────── public verbs ───────── */

  subscribe = (fn: () => void): (() => void) => {
    this.listeners.add(fn);
    return () => this.listeners.delete(fn);
  };

  getView = (): GameView => this.view;

  setRecord(record: { height: number; blocks: PlacedBlock[] } | null): void {
    this.record = record;
  }

  setSilhouette(on: boolean): void {
    this.showSilhouette = on;
  }

  /** Draw a finished tower without physics (your best, shown before a retry). */
  showTower(blocks: PlacedBlock[] | null, height: number | null = null): void {
    this.staticTower = blocks;
    if (blocks && height !== null) {
      this.lockedHeight = height;
      this.laserT = 10;
    }
  }

  setBottomInset(px: number): void {
    this.bottomInset = px;
  }

  start(): void {
    sfx.unlock();
    this.sim = this.makeSim();
    this.staticTower = null;
    this.placed = 0;
    this.timeLeft = BUILD_SECONDS;
    this.failReason = null;
    this.lockedHeight = null;
    this.laserT = 0;
    this.puffs = [];
    this.flashes.clear();
    this.phase = 'build';
    this.spawnHeld(this.held?.x ?? 0);
    this.cooldown = 0.15;
    this.emit(true);
  }

  rotate(dir: 1 | -1): void {
    if (!this.held || this.phase !== 'build') return;
    this.held.a += dir * ROT;
    // keep angles tidy
    this.held.a = Math.round(this.held.a / ROT) * ROT;
    this.clampHeld();
    sfx.rotate();
    this.emit();
  }

  drop(): void {
    if (this.phase !== 'build' || !this.held || this.cooldown > 0) return;
    const q = this.bp.queue[this.placed]!;
    this.clampHeld();
    this.sim.addBlock(q.s, q.m, this.held.x, this.held.y, this.held.a);
    sfx.drop();
    this.placed++;
    this.cooldown = 0.3;
    if (this.placed >= this.bp.queue.length) {
      this.held = null;
      this.phase = 'settle';
      this.settleT = 0;
    } else {
      const keepA = 0;
      const x = this.held.x;
      this.spawnHeld(x, keepA);
    }
    this.emit(true);
  }

  lockIn(): void {
    if (this.phase !== 'build' || this.placed === 0) return;
    this.held = null;
    this.phase = 'settle';
    this.settleT = 0;
    this.emit(true);
  }

  destroy(): void {
    this.destroyed = true;
    cancelAnimationFrame(this.raf);
    this.ro.disconnect();
    this.unbind();
  }

  /* ───────── internals ───────── */

  private makeSim(): Sim {
    const sim = new Sim(this.bp);
    sim.onImpact((i) => {
      sfx.impact(i.mats, i.speed);
      const n = Math.min(9, 2 + Math.floor(i.speed));
      for (let k = 0; k < n; k++) {
        const ang = -Math.PI / 2 + (Math.random() - 0.5) * Math.PI * 1.4;
        const sp = 0.6 + Math.random() * Math.min(2.2, i.speed * 0.3);
        this.puffs.push({ x: i.x, y: i.y, vx: Math.cos(ang) * sp, vy: Math.sin(ang) * sp * 0.6, r: 0.07 + Math.random() * 0.09, life: 0.45, max: 0.45 });
      }
    });
    return sim;
  }

  private dropLine(): number {
    return Math.max(this.sim.peak(), foundationTop(this.bp)) + DROP_CLEARANCE;
  }

  private spawnHeld(x: number, a = 0): void {
    const q = this.bp.queue[this.placed];
    if (!q) return;
    const y = -(this.dropLine() + 1.6) - shapeBottom(q.s, a);
    this.held = { x, y, a, dx: x, dy: y - 1.5 };
    this.clampHeld();
  }

  private clampHeld(): void {
    const h = this.held;
    const q = this.bp.queue[this.placed];
    if (!h || !q) return;
    const bottom = shapeBottom(q.s, h.a);
    const line = this.dropLine();
    const maxY = -line - bottom; // lowest allowed COM (y down)
    const minY = maxY - 7;
    h.y = Math.min(maxY, Math.max(minY, h.y));
    const r = SHAPES[q.s].radius;
    h.x = Math.min(X_LIMIT - r * 0.5, Math.max(-X_LIMIT + r * 0.5, h.x));
  }

  private resize(): void {
    const r = this.canvas.getBoundingClientRect();
    this.dpr = Math.min(3, window.devicePixelRatio || 1);
    this.w = Math.max(1, r.width);
    this.h = Math.max(1, r.height);
    this.canvas.width = Math.round(this.w * this.dpr);
    this.canvas.height = Math.round(this.h * this.dpr);
  }

  private fail(reason: string): void {
    if (this.phase === 'failed' || this.phase === 'locked') return;
    this.sim.setChecking(false);
    this.phase = 'failed';
    this.failReason = reason;
    this.held = null;
    sfx.collapse();
    for (const b of this.sim.blocks) if (this.sim.isLost(b)) this.flashes.set(b.id, 1);
    this.events.onFailed(reason);
    this.emit(true);
  }

  private beginCheck(): void {
    this.phase = 'check';
    this.checkT = 0;
    this.nextTick = 0;
    this.sim.setChecking(true);
    this.emit(true);
  }

  private finishCheck(): void {
    this.sim.setChecking(false);
    const height = Math.round(this.sim.peak() * 10) / 10;
    this.lockedHeight = height;
    this.phase = 'locked';
    this.laserT = 0;
    sfx.lockIn();
    this.events.onLocked(this.sim.snapshot(), height);
    this.emit(true);
  }

  private update(dt: number): void {
    if (this.cooldown > 0) this.cooldown -= dt;
    if (this.phase === 'build') {
      this.timeLeft -= dt;
      if (this.timeLeft <= 0) {
        this.timeLeft = 0;
        if (this.placed > 0) this.lockIn();
        else this.fail('Out of time');
      }
    }
    if (this.phase === 'settle') {
      this.settleT += dt;
      if ((this.settleT > 0.6 && this.sim.maxSpeed() < 0.15) || this.settleT > 3.5) this.beginCheck();
    }
    if (this.phase === 'check') {
      this.checkT += dt;
      if (this.checkT >= this.nextTick && this.checkT < CHECK_SECONDS) {
        const p = this.checkT / CHECK_SECONDS;
        sfx.tick(p);
        this.nextTick += 0.5 - p * 0.36;
      }
      if (this.checkT >= CHECK_SECONDS) {
        // the shake is over; the tower must also come to rest before it counts
        if (this.sim.maxSpeed() < SETTLE_SPEED) this.finishCheck();
        else if (this.checkT >= CHECK_SECONDS + SETTLE_GRACE) this.fail('The tower never came to rest');
      }
    }
    if (this.phase === 'build' || this.phase === 'settle' || this.phase === 'check') {
      if (this.sim.lostCount() > 0) this.fail(this.phase === 'check' ? 'The tower failed the load test' : 'A block fell into the void');
    }
    if (this.phase === 'locked') this.laserT += dt;

    // physics
    if (this.phase !== 'idle') {
      this.acc += dt * 1000;
      let n = 0;
      while (this.acc >= STEP_MS && n < 8) {
        if (this.phase === 'check') this.sim.quake = quakeAt(this.checkT);
        this.sim.step();
        this.acc -= STEP_MS;
        n++;
      }
      if (n >= 8) this.acc = 0;
    }

    // held block follows its target and is pushed up if the tower grows into it
    if (this.held) {
      this.clampHeld();
      const k = Math.min(1, dt * 22);
      this.held.dx += (this.held.x - this.held.dx) * k;
      this.held.dy += (this.held.y - this.held.dy) * k;
    }

    for (const p of this.puffs) {
      p.life -= dt;
      p.x += p.vx * dt;
      p.y += p.vy * dt;
      p.vx *= 0.9;
      p.vy *= 0.9;
    }
    this.puffs = this.puffs.filter((p) => p.life > 0);
    for (const [id, f] of this.flashes) {
      const nf = f - dt * 1.5;
      if (nf <= 0) this.flashes.delete(id);
      else this.flashes.set(id, nf);
    }
    this.updateCamera(dt);
  }

  private updateCamera(dt: number): void {
    const availH = Math.max(120, this.h - this.bottomInset);
    const base = Math.min((this.w - 34) / 16.5, this.h / 21.5);
    let scale = base;
    let focus: number;
    if (this.held) {
      const q = this.bp.queue[this.placed]!;
      focus = -this.held.y + SHAPES[q.s].radius + 1.4;
    } else {
      focus = Math.max(this.sim.peak(), this.lockedHeight ?? 0, this.staticTower ? this.towerTop(this.staticTower) : 0, foundationTop(this.bp)) + 2;
    }
    if (this.showSilhouette && this.record) focus = Math.max(focus, this.record.height + 1.5);
    if (this.bottomInset > 0) {
      scale = Math.min(base, (availH - 34) / (focus + 2.2));
    }
    const defaultOy = availH - 2.2 * scale;
    const oy = Math.max(defaultOy, 26 + focus * scale);
    const ox = 34 + (this.w - 34) / 2;
    if (!this.camReady) {
      this.cam = { scale, ox, oy };
      this.camReady = true;
      return;
    }
    const k = Math.min(1, dt * 5);
    this.cam.scale += (scale - this.cam.scale) * k;
    this.cam.oy += (oy - this.cam.oy) * k;
    this.cam.ox = ox;
  }

  private towerTop(blocks: PlacedBlock[]): number {
    let t = 0;
    for (const b of blocks) t = Math.max(t, -b.y + SHAPES[b.s].radius);
    return t;
  }

  private draw(): void {
    const { ctx, cam: c, w, h } = this;
    ctx.setTransform(this.dpr, 0, 0, this.dpr, 0, 0);
    drawSheet(ctx, c, w, h);
    if (this.showSilhouette && this.record) drawSilhouette(ctx, c, this.record.blocks);

    const seesaws: SeesawPose[] = this.sim.seesaws.map((s) => ({ x: s.body.position.x / 20, y: s.body.position.y / 20, a: s.body.angle, w: s.w, h: s.h }));
    drawFoundation(ctx, c, this.bp, seesaws);

    if (this.staticTower && this.phase === 'idle') for (const b of this.staticTower) drawBlock(ctx, c, b);
    for (const b of this.sim.blocks) drawBlock(ctx, c, this.pose(b), { flash: this.flashes.get(b.id) ?? 0 });

    drawDatum(ctx, c, w, h);

    // reference levels
    if (this.bp.par > 0) drawLevel(ctx, c, w, this.bp.par, `par ${this.bp.par.toFixed(1)}m`, SAGE_DARK, { dash: [2, 4] });
    if (this.record && this.record.height > 0 && Math.abs(this.record.height - this.bp.par) > 0.4)
      drawLevel(ctx, c, w, this.record.height, `record ${this.record.height.toFixed(1)}m`, SLATE, { dash: [6, 3] });

    if (this.phase === 'build' || this.phase === 'settle' || this.phase === 'check') {
      const peak = this.sim.peak();
      if (peak > 0) drawLevel(ctx, c, w, peak, `${peak.toFixed(1)}m`, INK, { dash: [1, 3], strong: true });
    }

    if (this.held && this.phase === 'build') {
      const q = this.bp.queue[this.placed]!;
      const line = this.dropLine();
      const ly = Math.round(c.oy - line * c.scale) + 0.5;
      ctx.strokeStyle = 'rgba(200,90,50,0.55)';
      ctx.setLineDash([10, 5]);
      ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.moveTo(34, ly);
      ctx.lineTo(w, ly);
      ctx.stroke();
      ctx.setLineDash([]);
      ctx.font = `500 9.5px ${MONO}`;
      ctx.fillStyle = TERRA;
      ctx.textAlign = 'left';
      ctx.textBaseline = 'bottom';
      ctx.fillText('drop line', 40, ly - 2);

      const land = this.sim.surfaceBelow(this.held.dx, this.held.dy + 0.05);
      this.lastLand = land;
      drawPlumb(ctx, c, { x: this.held.dx, y: this.held.dy }, land, h);
      drawBlock(ctx, c, { s: q.s, m: q.m, x: this.held.dx, y: this.held.dy, a: this.held.a }, { alpha: 0.94 });
      // angle readout next to the block when tilted
      const deg = Math.round((((this.held.a * 180) / Math.PI) % 360 + 540) % 360 - 180);
      if (deg !== 0) {
        const sx = c.ox + this.held.dx * c.scale + SHAPES[q.s].radius * c.scale + 8;
        const sy = c.oy + this.held.dy * c.scale;
        ctx.font = `600 10px ${MONO}`;
        ctx.fillStyle = INK;
        ctx.textBaseline = 'middle';
        ctx.fillText(`${deg > 0 ? '+' : ''}${deg}°`, Math.min(w - 40, sx), sy);
      }
    }

    drawPuffs(ctx, c, this.puffs);

    if (this.phase === 'check') this.drawCountdown();
    if (this.lockedHeight !== null && (this.phase === 'locked' || this.phase === 'idle')) this.drawLaser(this.lockedHeight);

    drawRuler(ctx, c, h);
  }

  private pose(b: LiveBlock): PlacedBlock {
    return { s: b.s, m: b.m, x: b.body.position.x / 20, y: b.body.position.y / 20, a: b.body.angle };
  }

  private drawCountdown(): void {
    const { ctx, w } = this;
    const left = Math.max(0, CHECK_SECONDS - this.checkT);
    const cx = 34 + (w - 34) / 2;
    const y = 34;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'alphabetic';
    ctx.font = `500 10px ${MONO}`;
    ctx.fillStyle = INK;
    ctx.fillText(this.checkT >= CHECK_SECONDS ? 'settling' : 'load test', cx, y - 12);
    ctx.font = `600 30px ${MONO}`;
    ctx.fillText(`${left.toFixed(1)}s`, cx, y + 18);
    const bw = 120;
    ctx.fillStyle = PAPER;
    ctx.strokeStyle = INK;
    ctx.lineWidth = 1.5;
    ctx.fillRect(cx - bw / 2, y + 26, bw, 6);
    ctx.strokeRect(cx - bw / 2, y + 26, bw, 6);
    ctx.fillStyle = BRASS;
    ctx.fillRect(cx - bw / 2 + 1, y + 27, (bw - 2) * Math.min(1, this.checkT / CHECK_SECONDS), 4);
  }

  /** Lock-in: a brass rule sweeps up from the datum to the locked height. */
  private drawLaser(height: number): void {
    const { ctx, cam: c, w } = this;
    const t = easeOut(this.laserT / 0.8);
    const hh = height * t;
    const y = Math.round(c.oy - hh * c.scale) + 0.5;
    ctx.strokeStyle = BRASS;
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(34, y);
    ctx.lineTo(w, y);
    ctx.stroke();
    ctx.lineWidth = 1;
    ctx.strokeStyle = INK;
    for (let x = 40; x < w; x += 12) {
      ctx.beginPath();
      ctx.moveTo(x + 0.5, y - 3);
      ctx.lineTo(x + 0.5, y + 3);
      ctx.stroke();
    }
    // tag
    const label = `${hh.toFixed(1)}m`;
    ctx.font = `600 13px ${MONO}`;
    const tw = ctx.measureText(label).width;
    const x = 42;
    ctx.fillStyle = BRASS;
    ctx.strokeStyle = INK;
    ctx.lineWidth = 1.5;
    ctx.fillRect(x, y - 22, tw + 14, 18);
    ctx.strokeRect(x, y - 22, tw + 14, 18);
    ctx.fillStyle = INK;
    ctx.textAlign = 'left';
    ctx.textBaseline = 'middle';
    ctx.fillText(label, x + 7, y - 12.5);
  }

  private buildView(): GameView {
    const deg = this.held ? Math.round((this.held.a * 180) / Math.PI) : 0;
    return {
      phase: this.phase,
      peak: Math.round((this.phase === 'idle' ? (this.lockedHeight ?? 0) : this.phase === 'locked' ? (this.lockedHeight ?? 0) : this.sim.peak()) * 10) / 10,
      placed: this.placed,
      total: this.bp.queue.length,
      timeLeft: Math.ceil(this.timeLeft * 10) / 10,
      checkLeft: Math.max(0, Math.ceil((CHECK_SECONDS - this.checkT) * 10) / 10),
      angleDeg: deg,
      canDrop: this.phase === 'build' && !!this.held,
      canLock: this.phase === 'build' && this.placed > 0,
      failReason: this.failReason,
      lockedHeight: this.lockedHeight,
      queueIndex: this.placed,
    };
  }

  private emit(force = false): void {
    const v = this.buildView();
    const key = JSON.stringify(v);
    if (!force && key === this.viewKey) return;
    this.viewKey = key;
    this.view = v;
    for (const l of this.listeners) l();
  }

  private frame = (now: number): void => {
    if (this.destroyed) return;
    const dt = Math.min(0.05, (now - this.last) / 1000);
    this.last = now;
    this.update(dt);
    this.draw();
    this.emit();
    this.raf = requestAnimationFrame(this.frame);
  };

  /* ───────── input ───────── */

  private worldAt(e: PointerEvent | WheelEvent | MouseEvent) {
    const r = this.canvas.getBoundingClientRect();
    return toWorld(this.cam, e.clientX - r.left, e.clientY - r.top);
  }

  private onDown = (e: PointerEvent): void => {
    sfx.unlock();
    if (this.phase !== 'build' || !this.held) return;
    if (e.pointerType === 'mouse' && e.button === 2) {
      this.rotate(1);
      return;
    }
    if (e.button !== 0) return;
    this.canvas.setPointerCapture(e.pointerId);
    const p = this.worldAt(e);
    const mouse = e.pointerType === 'mouse';
    this.pointer = {
      id: e.pointerId,
      type: e.pointerType,
      sx: e.clientX,
      sy: e.clientY,
      moved: false,
      // touch drags keep the grab offset so the finger never covers the block
      offX: mouse ? 0 : this.held.x - p.x,
      offY: mouse ? 0 : this.held.y - p.y,
    };
    if (mouse) {
      this.held.x = p.x;
      this.held.y = p.y;
      this.clampHeld();
    }
  };

  private onMove = (e: PointerEvent): void => {
    if (this.phase !== 'build' || !this.held) return;
    const p = this.worldAt(e);
    if (this.pointer && this.pointer.id === e.pointerId) {
      if (Math.hypot(e.clientX - this.pointer.sx, e.clientY - this.pointer.sy) > 8) this.pointer.moved = true;
      this.held.x = p.x + this.pointer.offX;
      this.held.y = p.y + this.pointer.offY;
      this.clampHeld();
    } else if (e.pointerType === 'mouse') {
      this.held.x = p.x;
      this.held.y = p.y;
      this.clampHeld();
    }
  };

  private onUp = (e: PointerEvent): void => {
    const ptr = this.pointer;
    if (!ptr || ptr.id !== e.pointerId) return;
    this.pointer = null;
    if (this.phase !== 'build') return;
    if (ptr.type === 'mouse' || ptr.moved) this.drop();
    else this.rotate(1); // a tap without a drag rotates
  };

  private onCancel = (): void => {
    this.pointer = null;
  };

  private onWheel = (e: WheelEvent): void => {
    if (this.phase !== 'build') return;
    e.preventDefault();
    this.rotate(e.deltaY > 0 ? 1 : -1);
  };

  private onKey = (e: KeyboardEvent): void => {
    if (e.target instanceof HTMLInputElement || e.metaKey || e.ctrlKey || e.altKey) return;
    const k = e.key.toLowerCase();
    if (this.phase !== 'build') return;
    if (k === 'q') this.rotate(-1);
    else if (k === 'e' || k === 'r' || k === ' ') this.rotate(1);
    else if (k === 'enter' || k === 'arrowdown' || k === 's') this.drop();
    else if (k === 'l') this.lockIn();
    else if (k === 'arrowleft' || k === 'a') {
      if (this.held) this.held.x -= 0.25;
    } else if (k === 'arrowright' || k === 'd') {
      if (this.held) this.held.x += 0.25;
    } else if (k === 'arrowup' || k === 'w') {
      if (this.held) this.held.y -= 0.25;
    } else return;
    e.preventDefault();
    this.clampHeld();
  };

  private onContext = (e: Event): void => e.preventDefault();

  private bindInput(): void {
    const c = this.canvas;
    c.addEventListener('pointerdown', this.onDown);
    c.addEventListener('pointermove', this.onMove);
    c.addEventListener('pointerup', this.onUp);
    c.addEventListener('pointercancel', this.onCancel);
    c.addEventListener('wheel', this.onWheel, { passive: false });
    c.addEventListener('contextmenu', this.onContext);
    window.addEventListener('keydown', this.onKey);
  }

  private unbind(): void {
    const c = this.canvas;
    c.removeEventListener('pointerdown', this.onDown);
    c.removeEventListener('pointermove', this.onMove);
    c.removeEventListener('pointerup', this.onUp);
    c.removeEventListener('pointercancel', this.onCancel);
    c.removeEventListener('wheel', this.onWheel);
    c.removeEventListener('contextmenu', this.onContext);
    window.removeEventListener('keydown', this.onKey);
  }

  /** Dev/testing: advance the game by `seconds` without rAF (hidden tabs pause rAF). */
  debugStep(seconds: number): void {
    const n = Math.ceil(seconds * 60);
    for (let i = 0; i < n; i++) {
      this.update(1 / 60);
      this.emit();
    }
    this.draw();
  }

  /** Dev/testing: place the held block at a world position and angle (degrees). */
  debugAim(x: number, y: number | null, deg: number): void {
    if (!this.held) return;
    this.held.x = x;
    if (y !== null) this.held.y = y;
    this.held.a = (deg * Math.PI) / 180;
    this.held.dx = x;
    this.clampHeld();
    this.held.dy = this.held.y;
  }

  /** Last plumb landing point (for tests / hints). */
  get landing(): number | null {
    return this.lastLand;
  }
}
