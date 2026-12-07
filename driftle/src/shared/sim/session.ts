import { createGhostFrames, encodeGhost, type GhostFrames } from '../ghost';
import { CHASSIS } from '../livery';
import type { ChassisId } from '../livery';
import { generateTrack, poseAt, TrackLocator, WALL, type Track } from '../track';
import { gateCrossing, trackGates, type Gate } from '../gates';
import { GHOST_STRIDE, MS_TO_MPH, PHYSICS_DT } from '../tuning';
import type { DayKey } from '../date';
import type { TelemetryDelta } from '../api';
import { CHASSIS_SPECS, type ChassisSpec } from './chassis';
import { createInput, type InputState } from './input';
import { createCar, KinematicPhysics, roadGround, speedOf, type CarPhysics, type CarState, type GroundSampler } from './physics';

export type Phase = 'grid' | 'running' | 'finishing' | 'finished';

export type RunResult = {
  timeMs: number;
  splitsMs: [number, number, number];
  topSpeedMph: number;
  gearSeconds: [number, number, number, number, number];
  driftMeters: number;
  ghost: string;
};

export type SessionEvents = {
  phase: (phase: Phase) => void;
  start: () => void;
  finish: (result: RunResult) => void;
  split: (index: number, ms: number) => void;
  impact: (speed: number) => void;
  splash: (speed: number) => void;
};

/** Snapshot used for render interpolation. */
export type Pose = { x: number; z: number; yaw: number; y: number };

/**
 * One player's driving session on a daily track: fixed-timestep simulation, timer, sector
 * splits, the 15 Hz ghost recorder, and counters for the server's daily stats.
 * Reset is O(1): it just reinitializes plain objects (well under the 50 ms budget).
 */
export class RunSession {
  readonly track: Track;
  readonly locator: TrackLocator;
  readonly input: InputState = createInput();
  car: CarState;
  spec: ChassisSpec;
  phase: Phase = 'grid';
  /** physics steps since the timer started */
  steps = 0;
  timeMs = 0;
  splitsMs: number[] = [];
  topSpeed = 0;
  gearSeconds: [number, number, number, number, number] = [0, 0, 0, 0, 0];
  runDriftMeters = 0;
  finishMs = 0;
  /** render interpolation */
  prev: Pose = { x: 0, z: 0, yaw: 0, y: 0 };
  /** physics backend: kinematic by default, a rigid-body engine once the client supplies one */
  private physics: CarPhysics;
  private readonly kinematic: KinematicPhysics;
  alpha = 0;
  /** counters not yet reported to the server */
  pending: TelemetryDelta = { resets: 0, wrecks: 0, driftMeters: 0 };

  private frames: GhostFrames = createGhostFrames();
  private acc = 0;
  private phaseListeners = new Set<SessionEvents['phase']>();
  private startListeners = new Set<SessionEvents['start']>();
  private finishListeners = new Set<SessionEvents['finish']>();
  private splitListeners = new Set<SessionEvents['split']>();
  private impactListeners = new Set<SessionEvents['impact']>();
  private splashListeners = new Set<SessionEvents['splash']>();
  private lastImpactStep = -100;
  private readonly gates: [Gate, Gate, Gate];
  /** furthest road progress while actually on the road (recover target) */
  private roadS = 0;

  constructor(day: DayKey, chassis: ChassisId) {
    this.track = generateTrack(day);
    this.locator = new TrackLocator(this.track);
    this.gates = trackGates(this.track);
    this.roadS = this.track.startS;
    this.spec = CHASSIS_SPECS[chassis] ?? CHASSIS_SPECS[CHASSIS[0].id];
    this.kinematic = new KinematicPhysics(this.track, this.locator, this.spec, roadGround(this.track, this.locator));
    this.physics = this.kinematic;
    this.car = this.spawnCar();
  }

  onPhase(fn: SessionEvents['phase']): () => void {
    this.phaseListeners.add(fn);
    return () => this.phaseListeners.delete(fn);
  }

  onStart(fn: SessionEvents['start']): () => void {
    this.startListeners.add(fn);
    return () => this.startListeners.delete(fn);
  }

  onFinish(fn: SessionEvents['finish']): () => void {
    this.finishListeners.add(fn);
    return () => this.finishListeners.delete(fn);
  }

  onSplit(fn: SessionEvents['split']): () => void {
    this.splitListeners.add(fn);
    return () => this.splitListeners.delete(fn);
  }

  onSplash(fn: SessionEvents['splash']): () => void {
    this.splashListeners.add(fn);
    return () => this.splashListeners.delete(fn);
  }

  /** Swap in the terrain + water sampler for the kinematic model. */
  setGround(ground: GroundSampler): void {
    this.kinematic.setGround(ground);
    if (this.phase === 'grid') this.reset(false);
  }

  /** Hand the car to a different physics engine (the client's rigid-body vehicle). */
  setPhysics(physics: CarPhysics): void {
    this.physics = physics;
    physics.setChassis(this.spec);
    this.reset(false);
  }

  onImpact(fn: SessionEvents['impact']): () => void {
    this.impactListeners.add(fn);
    return () => this.impactListeners.delete(fn);
  }

  private spawnCar(): CarState {
    const p = poseAt(this.track, this.track.startS);
    const car = createCar(p.x, p.z, p.heading);
    car.trackIndex = Math.round(this.track.startS);
    car.s = this.track.startS;
    this.physics.place(car, p.x, p.z, p.heading);
    this.prev = { x: p.x, z: p.z, yaw: p.heading, y: car.y };
    return car;
  }

  setChassis(chassis: ChassisId): void {
    this.spec = CHASSIS_SPECS[chassis];
    this.physics.setChassis(this.spec);
    this.kinematic.setChassis(this.spec);
    // a rebuilt rigid body has to be placed back on the grid
    if (this.phase === 'grid' && this.physics !== this.kinematic) this.reset(false);
  }

  private setPhase(phase: Phase): void {
    this.phase = phase;
    for (const fn of this.phaseListeners) fn(phase);
  }

  /** Instant restart back to the grid. */
  reset(countAsReset = true): void {
    this.roadS = this.track.startS;
    if (countAsReset && this.phase !== 'grid') this.pending.resets++;
    this.car = this.spawnCar();
    this.steps = 0;
    this.timeMs = 0;
    this.splitsMs = [];
    this.topSpeed = 0;
    this.gearSeconds = [0, 0, 0, 0, 0];
    this.runDriftMeters = 0;
    this.finishMs = 0;
    this.frames = createGhostFrames();
    this.acc = 0;
    this.alpha = 0;
    this.setPhase('grid');
  }

  /**
   * Recover (R): drop the car back on the centerline at its current progress, pointing down
   * the road, at rest. The clock keeps running, so it's a rescue, not a shortcut.
   */
  recover(): void {
    if (this.phase !== 'running') return;
    // back to where you last were on the road, so recovering never skips ahead
    const s = Math.max(this.track.startS, Math.min(this.roadS, this.track.length - 3));
    const p = poseAt(this.track, s);
    this.physics.place(this.car, p.x, p.z, p.heading);
    this.prev.y = this.car.y;
    this.car.trackIndex = Math.round(s);
    this.car.s = s;
    this.prev.x = p.x;
    this.prev.z = p.z;
    this.prev.yaw = p.heading;
    this.pending.resets++;
  }

  takePending(): TelemetryDelta {
    const out = { ...this.pending, driftMeters: Math.round(this.pending.driftMeters) };
    this.pending = { resets: 0, wrecks: 0, driftMeters: this.pending.driftMeters - out.driftMeters };
    return out;
  }

  /** Advance real time; runs as many fixed steps as needed (capped to avoid spiral of death). */
  advance(realDt: number): void {
    this.acc += Math.min(realDt, 0.1);
    let guard = 0;
    while (this.acc >= PHYSICS_DT && guard++ < 8) {
      this.prev.x = this.car.x;
      this.prev.z = this.car.z;
      this.prev.yaw = this.car.yaw;
      this.prev.y = this.car.y;
      this.step();
      this.acc -= PHYSICS_DT;
    }
    if (guard >= 8) this.acc = 0;
    this.alpha = this.acc / PHYSICS_DT;
  }

  private record(): void {
    this.frames.x.push(this.car.x);
    this.frames.z.push(this.car.z);
    this.frames.yaw.push(this.car.yaw);
    this.frames.drift.push(this.car.drifting);
  }

  private step(): void {
    const i = this.input;
    if (this.phase === 'grid') {
      if (i.up || i.down || i.left || i.right) {
        this.steps = 0;
        this.timeMs = 0;
        this.frames = createGhostFrames();
        this.record(); // frame 0 = the grid
        this.setPhase('running');
        for (const fn of this.startListeners) fn();
      } else {
        return;
      }
    }

    const driving = this.phase === 'running' || this.phase === 'finishing';
    const prevX = this.car.x;
    const prevZ = this.car.z;
    const ev = this.physics.step(this.car, i, driving || this.phase === 'finished');
    if (ev.splash > 2) for (const fn of this.splashListeners) fn(ev.splash);
    if (this.phase === 'finished' && !i.up) {
      // coast to a stop past the line
      this.car.vx *= 0.985;
      this.car.vz *= 0.985;
    }

    if (ev.impact > 9 && this.steps - this.lastImpactStep > 30) {
      this.lastImpactStep = this.steps;
      if (this.phase === 'running') this.pending.wrecks++;
      for (const fn of this.impactListeners) fn(ev.impact);
    } else if (ev.impact > 3) {
      for (const fn of this.impactListeners) fn(ev.impact);
    }

    if (this.phase !== 'running' && this.phase !== 'finishing') return;
    if (Math.abs(this.car.lateral) <= WALL && this.car.s - this.roadS < 12) this.roadS = Math.max(this.roadS, this.car.s);

    this.steps++;
    this.timeMs = this.steps * PHYSICS_DT * 1000;
    const speed = speedOf(this.car);
    this.topSpeed = Math.max(this.topSpeed, speed);
    const gi = Math.min(4, Math.max(0, this.car.gear - 1));
    this.gearSeconds[gi] = (this.gearSeconds[gi] ?? 0) + PHYSICS_DT;
    if (this.car.drifting && speed > 6) {
      const d = Math.hypot(this.car.x - prevX, this.car.z - prevZ);
      this.runDriftMeters += d;
      this.pending.driftMeters += d;
    }

    if (this.phase === 'running') {
      const gate = this.gates[this.splitsMs.length];
      const frac = gate ? gateCrossing(gate, prevX, prevZ, this.car.x, this.car.z) : null;
      if (frac !== null) {
        const ms = Math.round((this.steps - 1 + frac) * PHYSICS_DT * 1000);
        this.splitsMs.push(ms);
        for (const fn of this.splitListeners) fn(this.splitsMs.length - 1, ms);
        if (this.splitsMs.length === 3) {
          this.finishMs = ms;
          this.timeMs = ms;
          this.setPhase('finishing');
        }
      }
    }

    if (this.steps % GHOST_STRIDE === 0) {
      this.record();
      if (this.phase === 'finishing') this.complete();
    }
  }

  private complete(): void {
    const [a, b, c] = this.splitsMs;
    const [g1, g2, g3, g4, g5] = this.gearSeconds;
    const r1 = (v: number) => Math.round(v * 10) / 10;
    const result: RunResult = {
      timeMs: this.finishMs,
      splitsMs: [a ?? 0, b ?? 0, c ?? 0],
      topSpeedMph: Math.round(this.topSpeed * MS_TO_MPH * 10) / 10,
      gearSeconds: [r1(g1), r1(g2), r1(g3), r1(g4), r1(g5)],
      driftMeters: Math.round(this.runDriftMeters),
      ghost: encodeGhost(this.frames),
    };
    this.timeMs = this.finishMs;
    this.setPhase('finished');
    for (const fn of this.finishListeners) fn(result);
  }

  /** The attempt so far, if it's worth archiving (running for at least `minMs`). */
  abandonedGhost(minMs = 3000): string | null {
    if (this.phase !== 'running' || this.timeMs < minMs || this.frames.x.length < 2) return null;
    return encodeGhost(this.frames);
  }

  /** Displayed timer value. */
  displayMs(): number {
    if (this.phase === 'grid') return 0;
    if (this.phase === 'finishing' || this.phase === 'finished') return this.finishMs;
    return this.timeMs + this.alpha * PHYSICS_DT * 1000;
  }

  /** Interpolated render pose. */
  renderPose(out: Pose): Pose {
    const a = this.phase === 'grid' ? 1 : this.alpha;
    out.x = this.prev.x + (this.car.x - this.prev.x) * a;
    out.z = this.prev.z + (this.car.z - this.prev.z) * a;
    out.yaw = this.prev.yaw + (this.car.yaw - this.prev.yaw) * a;
    out.y = this.prev.y + (this.car.y - this.prev.y) * a;
    return out;
  }
}
