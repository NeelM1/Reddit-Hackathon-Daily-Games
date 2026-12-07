import type { Course } from '../../shared/course';
import type { GhostEntry } from '../../shared/api';
import { angleOf } from '../../shared/trig';
import {
  DT,
  HZ,
  MAX_STROKES,
  POWER_STEPS,
  SPLASH_DELAY,
  launch,
  stepBall,
  type Ball,
  type Shot,
} from '../../shared/sim/physics';
import { buildTrack, decodeShots, sampleTrack, type GhostTrack, type TrackPose } from '../../shared/sim/track';
import { World } from '../scene/World';
import { ghostColor } from '../scene/palette';
import type { Sfx } from './audio';

/**
 * One playthrough of a hole: input → shots → the same fixed-step physics the server replays,
 * plus the ghost swarm (everyone's best round re-simulated from their shots and played on the
 * same clock as yours). The clock starts on your first touch.
 */

export type Phase = 'ready' | 'aiming' | 'rolling' | 'splash' | 'sinking' | 'done';

export type HudState = { strokes: number; ms: number; phase: Phase; started: boolean; idle: number };

export type FinishInfo = { shots: Shot[]; strokes: number; ms: number; sunk: boolean };

type GhostRuntime = {
  entry: GhostEntry;
  track: GhostTrack;
  pose: TrackPose;
  color: string;
  tag: HTMLDivElement;
  sunkAt: number;
  announced: boolean;
};

export type RoundOptions = {
  canvas: HTMLCanvasElement;
  input: HTMLElement;
  tagLayer: HTMLElement;
  course: Course;
  ghosts: GhostEntry[];
  sfx: Sfx;
  onHud: (h: HudState) => void;
  onStart: () => void;
  onFinish: (f: FinishInfo) => void;
  onGhostSink: (g: GhostEntry) => void;
};

const SHOT_TICK_BUDGET = HZ * 25;
const SHOW_TAGS = 7;

export class Round {
  readonly world: World;
  private o: RoundOptions;
  private ball: Ball;
  private phase: Phase = 'ready';
  private started = false;
  private tick = 0;
  private acc = 0;
  private shots: Shot[] = [];
  private strokes = 0;
  private shotTicks = 0;
  private origin = { x: 0, z: 0 };
  private splashEnd = 0;
  private sinkT = 0;
  private finishTick = 0;
  private lastHudMs = -1;
  private idle = 0;
  private raf = 0;
  private last = 0;
  private dead = false;
  private ghostsOn = true;
  private ghosts: GhostRuntime[] = [];

  // aiming
  private pointerId: number | null = null;
  private downX = 0;
  private downY = 0;
  private aimDir = { x: 1, z: 0 };
  private aimPower = 0;

  constructor(o: RoundOptions) {
    this.o = o;
    this.world = new World(o.canvas, o.course);
    this.ball = { x: o.course.tee.x, z: o.course.tee.z, vx: 0, vz: 0 };
    this.setGhosts(o.ghosts);
    this.bind();
    this.resize();
    this.emitHud(true);
    this.last = performance.now();
    this.raf = requestAnimationFrame(this.frame);
  }

  /* ───────────── ghosts ───────────── */

  setGhosts(entries: GhostEntry[]): void {
    for (const g of this.ghosts) g.tag.remove();
    this.ghosts = entries.map((entry) => {
      const tag = document.createElement('div');
      tag.className = `ghost-tag${entry.self ? ' self' : ''}`;
      tag.textContent = entry.self ? 'Your best' : entry.username;
      this.o.tagLayer.appendChild(tag);
      const color = entry.self ? '#ffffff' : ghostColor(entry.userId);
      tag.style.setProperty('--ghost', color);
      return {
        entry,
        track: buildTrack(this.o.course, decodeOrEmpty(entry.shots)),
        pose: { x: this.o.course.tee.x, z: this.o.course.tee.z, moving: false, done: false, strokes: 0 },
        color,
        tag,
        sunkAt: -1,
        announced: false,
      };
    });
    // only ghosts that actually hole out are worth chasing
    this.ghosts = this.ghosts.filter((g) => {
      const ok = g.track.result.ok && g.track.result.sunk;
      if (!ok) g.tag.remove();
      return ok;
    });
    this.world.ensureGhosts(this.ghosts.map((g) => g.color));
  }

  toggleGhosts(): boolean {
    this.ghostsOn = !this.ghostsOn;
    return this.ghostsOn;
  }

  /* ───────────── input ───────────── */

  private bind(): void {
    const el = this.o.input;
    el.addEventListener('pointerdown', this.onDown);
    el.addEventListener('pointermove', this.onMove);
    el.addEventListener('pointerup', this.onUp);
    el.addEventListener('pointercancel', this.onCancel);
    window.addEventListener('resize', this.resize);
  }

  private readonly onDown = (e: PointerEvent): void => {
    if (this.dead || this.pointerId !== null) return;
    this.o.sfx.unlock();
    if (this.phase !== 'ready') return;
    if (!this.started) {
      this.started = true;
      this.o.onStart();
    }
    this.pointerId = e.pointerId;
    this.o.input.setPointerCapture(e.pointerId);
    const r = this.o.input.getBoundingClientRect();
    this.downX = e.clientX - r.left;
    this.downY = e.clientY - r.top;
    this.aimPower = 0;
    this.phase = 'aiming';
    this.idle = 0;
    this.emitHud(true);
  };

  private readonly onMove = (e: PointerEvent): void => {
    if (e.pointerId !== this.pointerId || this.phase !== 'aiming') return;
    const r = this.o.input.getBoundingClientRect();
    const x = e.clientX - r.left;
    const y = e.clientY - r.top;
    const px = Math.hypot(x - this.downX, y - this.downY);
    const scale = Math.min(r.width, r.height) * 0.34;
    this.aimPower = Math.min(1, px / scale);
    const a = this.world.screenToGround(this.downX, this.downY);
    const b = this.world.screenToGround(x, y);
    if (a && b) {
      const dx = a.x - b.x;
      const dz = a.z - b.z;
      const len = Math.hypot(dx, dz);
      if (len > 1e-4) this.aimDir = { x: dx / len, z: dz / len };
    }
  };

  private readonly onUp = (e: PointerEvent): void => {
    if (e.pointerId !== this.pointerId) return;
    this.pointerId = null;
    if (this.phase !== 'aiming') return;
    if (this.aimPower < 0.05) {
      this.phase = 'ready';
      this.world.setAim(0, 0, 1, 0, null);
      this.emitHud(true);
      return;
    }
    this.shoot();
  };

  private readonly onCancel = (e: PointerEvent): void => {
    if (e.pointerId !== this.pointerId) return;
    this.pointerId = null;
    if (this.phase === 'aiming') this.phase = 'ready';
    this.world.setAim(0, 0, 1, 0, null);
  };

  private shoot(forced?: Shot): void {
    const p = Math.max(1, Math.min(POWER_STEPS, Math.round(Math.pow(this.aimPower, 1.35) * POWER_STEPS)));
    const shot: Shot = forced ? { ...forced, t: this.tick } : { t: this.tick, a: angleOf(this.aimDir.x, this.aimDir.z), p };
    this.shots.push(shot);
    this.strokes++;
    this.origin = { x: this.ball.x, z: this.ball.z };
    launch(this.ball, shot);
    this.shotTicks = 0;
    this.phase = 'rolling';
    this.world.setAim(0, 0, 1, 0, null);
    this.o.sfx.putt(this.aimPower);
    this.emitHud(true);
  }

  /* ───────────── loop ───────────── */

  private readonly frame = (now: number): void => {
    if (this.dead) return;
    const dt = Math.min(0.1, (now - this.last) / 1000);
    this.last = now;
    this.acc += dt;
    while (this.acc >= DT) {
      this.acc -= DT;
      this.fixedStep();
    }
    this.idle += dt;
    const ft = this.tick + (this.started ? this.acc / DT : 0);
    this.world.setMillTick(this.started ? ft : 0);

    // ball visuals
    if (this.phase === 'sinking') {
      this.sinkT += dt;
      const k = Math.min(1, this.sinkT / 0.28);
      const { x, z } = this.o.course.cup;
      const bx = this.ball.x + (x - this.ball.x) * k;
      const bz = this.ball.z + (z - this.ball.z) * k;
      this.world.setBall(bx, bz, k < 1, k * 0.3);
      if (k >= 1) this.finish(true);
    } else if (this.phase === 'splash') {
      this.world.setBall(this.ball.x, this.ball.z, false);
    } else if (this.phase !== 'done') {
      this.world.setBall(this.ball.x, this.ball.z, true);
    }
    if (this.phase === 'aiming') {
      this.world.setAim(this.ball.x, this.ball.z, this.aimDir.x, this.aimDir.z, this.aimPower >= 0.03 ? this.aimPower : null);
    }

    this.updateGhosts(ft);
    this.world.render(dt, this.ball.x, this.ball.z);
    this.emitHud(false);
    this.raf = requestAnimationFrame(this.frame);
  };

  private auto: Shot[] = [];

  /** Dev/test only: plays a recorded shot list on the live loop (checks it matches the replay). */
  autoplay(shots: Shot[]): void {
    this.reset();
    this.auto = [...shots];
    this.started = true;
    this.o.onStart();
  }

  private fixedStep(): void {
    if (this.auto.length && this.phase === 'ready' && this.started) {
      const next = this.auto[0];
      if (next && this.tick >= next.t) {
        this.auto.shift();
        this.aimPower = 0.5;
        this.shoot(next);
      }
    }
    if (!this.started || this.phase === 'done') return;
    if (this.phase === 'sinking') return;
    this.tick++;
    if (this.phase === 'splash') {
      if (this.tick >= this.splashEnd) {
        this.ball.x = this.origin.x;
        this.ball.z = this.origin.z;
        this.ball.vx = 0;
        this.ball.vz = 0;
        this.afterShot();
      }
      return;
    }
    if (this.phase !== 'rolling') return;
    this.shotTicks++;
    const r = stepBall(this.o.course, this.ball, this.tick);
    switch (r.event) {
      case 'wall':
        this.o.sfx.wall(r.impact);
        if (r.impact > 4) this.world.puff(this.ball.x, this.ball.z);
        break;
      case 'bumper':
        this.o.sfx.bumper();
        break;
      case 'blade':
        this.o.sfx.blade();
        break;
      case 'splash':
        this.o.sfx.splash();
        this.world.splash(this.ball.x, this.ball.z);
        this.strokes++;
        this.splashEnd = this.tick + SPLASH_DELAY;
        this.phase = 'splash';
        this.emitHud(true);
        return;
      case 'sunk':
        this.o.sfx.cup();
        this.finishTick = this.tick;
        this.phase = 'sinking';
        this.sinkT = 0;
        this.emitHud(true);
        return;
      case 'rest':
        this.afterShot();
        return;
      default:
        break;
    }
    if (this.shotTicks >= SHOT_TICK_BUDGET) {
      this.ball.vx = 0;
      this.ball.vz = 0;
      this.afterShot();
    }
  }

  private afterShot(): void {
    if (this.strokes >= MAX_STROKES) {
      this.finishTick = this.tick;
      this.strokes = MAX_STROKES;
      this.finish(false);
      return;
    }
    this.phase = 'ready';
    this.idle = 0;
    this.emitHud(true);
  }

  private finish(sunk: boolean): void {
    if (this.phase === 'done') return;
    this.phase = 'done';
    this.world.setBall(this.o.course.cup.x, this.o.course.cup.z, false);
    if (sunk) this.world.celebrate(this.strokes <= this.o.course.par - 1);
    this.emitHud(true);
    this.o.onFinish({ shots: [...this.shots], strokes: this.strokes, ms: Math.round((this.finishTick / HZ) * 1000), sunk });
  }

  private updateGhosts(ft: number): void {
    const near: Array<{ g: GhostRuntime; d: number }> = [];
    const out = { x: 0, y: 0 };
    this.ghosts.forEach((g, i) => {
      sampleTrack(g.track, ft, g.pose);
      const sunk = g.pose.done;
      if (sunk && g.sunkAt < 0) {
        g.sunkAt = ft;
        if (this.started && !g.announced) {
          g.announced = true;
          this.o.onGhostSink(g.entry);
        }
      }
      const sinkK = g.sunkAt >= 0 ? Math.min(1, (ft - g.sunkAt) / (HZ * 0.3)) : 0;
      // ghosts wait off-stage until you tee off, then all start together
      const visible = this.ghostsOn && this.started && sinkK < 1;
      this.world.setGhost(i, g.pose.x, g.pose.z, visible, sinkK * 0.3);
      if (visible) near.push({ g, d: Math.hypot(g.pose.x - this.ball.x, g.pose.z - this.ball.z) });
      else g.tag.style.opacity = '0';
    });
    near.sort((a, b) => a.d - b.d);
    const shown = new Set<GhostRuntime>();
    for (const n of near) {
      if (shown.size < SHOW_TAGS || n.g.entry.rank <= 3 || n.g.entry.self) shown.add(n.g);
    }
    // priority order (you, podium, then nearest) and no overlapping tags
    const ordered = near.map((n) => n.g).sort((a, b) => Number(b.entry.self) - Number(a.entry.self) || Number(b.entry.rank <= 3) - Number(a.entry.rank <= 3));
    const placed: Array<{ x: number; y: number; w: number }> = [];
    for (const g of ordered) {
      if (!shown.has(g) || !this.world.project(g.pose.x, this.world.ballY(g.pose.x, g.pose.z) + 0.2, g.pose.z, out)) {
        g.tag.style.opacity = '0';
        continue;
      }
      const w = Math.min(120, g.tag.offsetWidth || 70);
      if (placed.some((p) => Math.abs(p.x - out.x) < (p.w + w) / 2 && Math.abs(p.y - out.y) < 18)) {
        g.tag.style.opacity = '0';
        continue;
      }
      placed.push({ x: out.x, y: out.y, w });
      g.tag.style.opacity = '1';
      g.tag.style.transform = `translate(${out.x.toFixed(1)}px, ${out.y.toFixed(1)}px) translate(-50%, -100%)`;
    }
  }

  private emitHud(force: boolean): void {
    const ms = this.phase === 'done' || this.phase === 'sinking' ? Math.round((this.finishTick / HZ) * 1000) : Math.round(((this.tick + (this.started ? this.acc / DT : 0)) / HZ) * 1000);
    const bucket = Math.floor(ms / 100);
    if (!force && bucket === this.lastHudMs) return;
    this.lastHudMs = bucket;
    this.o.onHud({ strokes: this.strokes, ms, phase: this.phase, started: this.started, idle: this.idle });
  }

  private readonly resize = (): void => {
    const r = this.o.input.getBoundingClientRect();
    this.world.resize(r.width, r.height);
  };

  setHandlers(h: Pick<RoundOptions, 'onFinish' | 'onGhostSink'>): void {
    this.o = { ...this.o, ...h };
  }

  /** Back to the tee for another go (optionally with a refreshed ghost swarm). */
  reset(ghosts?: GhostEntry[]): void {
    this.ball = { x: this.o.course.tee.x, z: this.o.course.tee.z, vx: 0, vz: 0 };
    this.phase = 'ready';
    this.started = false;
    this.tick = 0;
    this.acc = 0;
    this.shots = [];
    this.strokes = 0;
    this.finishTick = 0;
    this.idle = 0;
    this.pointerId = null;
    if (ghosts) this.setGhosts(ghosts);
    for (const g of this.ghosts) {
      g.sunkAt = -1;
      g.announced = false;
    }
    this.world.setAim(0, 0, 1, 0, null);
    this.emitHud(true);
  }

  zoom(factor: number): void {
    this.world.zoomBy(factor);
  }

  destroy(): void {
    this.dead = true;
    cancelAnimationFrame(this.raf);
    const el = this.o.input;
    el.removeEventListener('pointerdown', this.onDown);
    el.removeEventListener('pointermove', this.onMove);
    el.removeEventListener('pointerup', this.onUp);
    el.removeEventListener('pointercancel', this.onCancel);
    window.removeEventListener('resize', this.resize);
    for (const g of this.ghosts) g.tag.remove();
    this.world.dispose();
  }
}

const decodeOrEmpty = (s: string): Shot[] => decodeShots(s) ?? [];
