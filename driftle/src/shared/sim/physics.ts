import { GEAR_TOPS, MAX_SPEED, PHYSICS_DT } from '../tuning';
import {
  ROAD_HALF,
  SURFACE_SAND,
  TrackLocator,
  WALL,
  WORLD_PAD,
  type Track,
} from '../track';
import type { ChassisSpec } from './chassis';
import type { InputState } from './input';

/**
 * Top-down arcade drift model, integrated at a fixed 60 Hz.
 *
 * The car keeps a world-space velocity and a heading. Each step the velocity is split into
 * forward/lateral components relative to the heading; lateral speed decays at a rate set by
 * tire grip. With full grip it dies instantly (the car goes where it points); with the
 * handbrake or past the slip limit grip collapses, the tail swings out, and the car slides
 * along its old velocity: a drift. Throttle in a drift converts slide back into drive.
 */
export type CarState = {
  x: number;
  z: number;
  yaw: number;
  vx: number;
  vz: number;
  yawRate: number;
  steer: number;
  drifting: boolean;
  /** last nearest track sample, used as a search hint */
  trackIndex: number;
  s: number;
  lateral: number;
  /** surface under the car */
  surface: 'asphalt' | 'sand' | 'dirt' | 'grass';
  gear: number;
  rpm: number;
  /** signed forward speed (m/s) */
  speed: number;
  /** slip angle (rad) */
  slip: number;
  /** visual lean from lateral load */
  lean: number;
  /** rear wheels locked by the handbrake this step */
  handbrake: boolean;
  /** body height and vertical speed (gravity, jumps) */
  y: number;
  vy: number;
  airborne: boolean;
  airTime: number;
  /** depth of water/lava the car is wading through (0 = dry) */
  waterDepth: number;
  /** full body orientation (x, y, z, w) when a rigid-body engine drives the car */
  orientation: [number, number, number, number] | null;
};

/** What's under a point: ground height and the liquid surface (-Infinity when dry). */
export type Ground = { h: number; water: number };
export type GroundSampler = (x: number, z: number) => Ground;

/** Fallback ground: the banked road surface extended flat sideways (used by server-side bots). */
export const roadGround = (track: Track, locator: TrackLocator): GroundSampler => {
  let hint = -1;
  return (x, z) => {
    const loc = locator.locate(x, z, hint);
    hint = loc.index;
    const lat = Math.max(-WALL, Math.min(WALL, loc.lateral));
    return { h: (track.y[loc.index] ?? 0) + lat * Math.sin(track.bank[loc.index] ?? 0), water: -Infinity };
  };
};

/** Where the car's wheels rest: the ground, or floating half-submerged in deep liquid. */
const restHeight = (g: Ground): number => (g.water > g.h + 0.45 ? g.water - 0.45 : g.h);

export type StepEvents = {
  /** impact speed (m/s) this step (map edge, hard landing), 0 if none */
  impact: number;
  /** speed at which the car hit water/lava this step, 0 if none */
  splash: number;
  /** touched down after airtime this step (seconds airborne) */
  landed: number;
};

/** Gravity (m/s²): a little heavier than real so jumps feel weighty, not floaty. */
const GRAVITY = 24;

const GEAR_ACCEL = [15, 11.5, 8.8, 6.6, 4.9];
/** Peak lateral acceleration on asphalt (m/s²): arcade-grippy, but hairpins still need a lift or a slide. */
const LATERAL_GRIP = 14.5;

export const createCar = (x: number, z: number, yaw: number): CarState => ({
  x,
  z,
  yaw,
  vx: 0,
  vz: 0,
  yawRate: 0,
  steer: 0,
  drifting: false,
  trackIndex: -1,
  s: 0,
  lateral: 0,
  surface: 'asphalt',
  gear: 1,
  rpm: 0.12,
  speed: 0,
  slip: 0,
  lean: 0,
  handbrake: false,
  y: 0,
  vy: 0,
  airborne: false,
  airTime: 0,
  waterDepth: 0,
  orientation: null,
});

const approach = (current: number, target: number, rate: number, dt: number): number =>
  current + (target - current) * (1 - Math.exp(-rate * dt));

export const stepCar = (
  car: CarState,
  input: InputState,
  track: Track,
  locator: TrackLocator,
  spec: ChassisSpec,
  driving: boolean,
  ground: GroundSampler
): StepEvents => {
  const dt = PHYSICS_DT;
  const events: StepEvents = { impact: 0, splash: 0, landed: 0 };
  const air = car.airborne;

  const loc = locator.locate(car.x, car.z, car.trackIndex);
  car.trackIndex = loc.index;
  car.s = loc.s;
  car.lateral = loc.lateral;
  const absLat = Math.abs(loc.lateral);
  const sand = track.surface[loc.index] === SURFACE_SAND;
  car.surface = absLat > WALL ? 'grass' : absLat > ROAD_HALF ? 'dirt' : sand ? 'sand' : 'asphalt';
  const offCamber = track.offCamber[loc.index] === 1;

  // off-road is a light penalty: a bit less grip and top speed, not a wall of mud
  const SURF = { asphalt: [1, 0, 1], sand: [0.7, 0.25, 0.97], dirt: [0.85, 0.12, 0.95], grass: [0.8, 0.18, 0.92] } as const;
  let [gripK, dragK, topK] = SURF[car.surface];
  // wading: water/lava eats grip and speed, and deep water bogs you down completely
  if (car.waterDepth > 0.05) {
    const deep = Math.min(1, car.waterDepth / 1.2);
    gripK *= 0.45 - 0.2 * deep;
    dragK += 0.6 + 2.8 * deep;
    topK *= 0.45 - 0.25 * deep;
  }
  // in the air the tyres touch nothing
  const traction = air ? 0 : 1;
  const surfaceGrip = gripK * (offCamber && car.surface === 'asphalt' ? 0.8 : 1);
  const surfaceDrag = air ? 0.01 : dragK;
  const topSpeed = MAX_SPEED * spec.top * topK;

  const fx = Math.sin(car.yaw);
  const fz = Math.cos(car.yaw);
  const rx = -fz;
  const rz = fx;
  let vf = car.vx * fx + car.vz * fz;
  let vl = car.vx * rx + car.vz * rz;

  const throttle = driving && input.up && !air;
  const brake = driving && input.down && !air;
  const handbrake = driving && input.brake && !air;
  const steerInput = driving ? (input.left ? 1 : 0) - (input.right ? 1 : 0) : 0;

  /* ── longitudinal ── */
  const absF = Math.abs(vf);
  let gear = 1;
  while (gear < 5 && absF > (GEAR_TOPS[gear - 1] ?? MAX_SPEED)) gear++;
  if (throttle) {
    const headroom = Math.max(0, 1 - (vf / topSpeed) ** 2);
    const a = (GEAR_ACCEL[gear - 1] ?? 5) * spec.accel * (vf < 0 ? 2.2 : 1);
    vf += a * headroom * dt * (car.drifting ? 0.85 : 1);
  } else if (brake) {
    if (vf > 0.4) vf -= 24 * dt;
    else vf = Math.max(-11, vf - 9 * dt);
  } else {
    // engine braking + rolling resistance
    const roll = Math.min(Math.abs(vf), 1.6 * dt);
    vf -= Math.sign(vf) * roll;
  }
  // locked rears scrub speed; less when the car is already sideways (the slide carries momentum)
  if (handbrake && vf > 0) vf = Math.max(0, vf - (car.drifting ? 3.2 : 7) * dt);
  vf *= Math.exp(-(0.012 + surfaceDrag) * dt);
  // hills: gravity pulls you back uphill and pushes you faster downhill
  if (!air) {
    const ax = Math.sin(car.yaw) * 0.9;
    const az = Math.cos(car.yaw) * 0.9;
    const grade = (restHeight(ground(car.x + ax, car.z + az)) - restHeight(ground(car.x - ax, car.z - az))) / 1.8;
    vf -= GRAVITY * 0.55 * Math.max(-0.5, Math.min(0.5, grade)) * dt;
  }
  if (vf > topSpeed) vf = approach(vf, topSpeed, 3, dt);

  /* ── steering & yaw ── */
  const speedFactor = 1 / (1 + Math.abs(vf) / 17);
  const steerTarget = steerInput * spec.maxSteer * (0.35 + 0.65 * speedFactor);
  car.steer = approach(car.steer, steerTarget, steerInput === 0 ? 9 : 6, dt);

  const slip = Math.atan2(vl, Math.max(1, Math.abs(vf)));
  const absSlip = Math.abs(slip);
  // the handbrake breaks rear traction even at low speed (pivot / hairpin turns)
  const speedOk = Math.abs(vf) > (handbrake ? 3.5 : 7);
  const pulled = handbrake && !car.handbrake;
  if (!car.drifting && speedOk && ((handbrake && Math.abs(car.steer) > 0.06) || absSlip > 0.32)) car.drifting = true;
  if (car.drifting && (!speedOk || (!handbrake && absSlip < 0.07))) car.drifting = false;
  // yanking the handbrake mid-turn kicks the tail out immediately
  if (pulled && steerInput !== 0 && Math.abs(vf) > 3.5) {
    car.yawRate += steerInput * 1.4 * spec.rotation * Math.min(1, Math.abs(vf) / 12);
  }
  car.handbrake = handbrake;

  // Tires saturate: grip-mode rotation is capped at what the lateral grip can sustain
  // (yaw rate ≈ a_lat / v). Asking for more makes the front push wide.
  const latLimit = LATERAL_GRIP * spec.grip * surfaceGrip;
  const geomYawRate = (vf * Math.tan(car.steer)) / spec.wheelbase;
  const yawCap = (latLimit * 1.15) / Math.max(4, Math.abs(vf));
  const gripYawRate = Math.max(-yawCap, Math.min(yawCap, geomYawRate));
  let yawTarget = gripYawRate;
  if (car.drifting) {
    // extra rotation from the steering input lets you hold and adjust the angle
    yawTarget = geomYawRate * 0.9 + steerInput * 1.1 * spec.rotation * Math.min(1, Math.abs(vf) / 14);
  }
  // airborne: the car keeps whatever spin it took off with (slowly damped)
  if (air) car.yawRate *= Math.exp(-0.6 * dt);
  else car.yawRate = approach(car.yawRate, yawTarget, car.drifting ? 4.2 : 9, dt);
  car.yaw += car.yawRate * dt;

  /* ── lateral grip (re-project velocity onto the new heading) ── */
  const nfx = Math.sin(car.yaw);
  const nfz = Math.cos(car.yaw);
  const nrx = -nfz;
  const nrz = nfx;
  const wx = fx * vf + rx * vl;
  const wz = fz * vf + rz * vl;
  vf = wx * nfx + wz * nfz;
  vl = wx * nrx + wz * nrz;

  const gripRate = traction * (car.drifting
    ? (handbrake ? 0.9 : 2.1) * spec.slide * (throttle ? 0.85 : 1.15)
    : 11 * spec.grip * surfaceGrip);
  // lateral force is limited: past the limit the car keeps sliding instead of snapping straight
  const maxLoss = traction * (car.drifting ? latLimit * 0.62 : latLimit) * dt;
  const lost = Math.max(-maxLoss, Math.min(maxLoss, vl * (1 - Math.exp(-gripRate * dt))));
  vl -= lost;
  // power-slide: throttle turns part of the scrubbed slide back into forward drive
  if (car.drifting && throttle) vf += Math.abs(lost) * 0.55;
  else vf -= Math.abs(lost) * 0.08 * Math.sign(vf);

  car.vx = nfx * vf + nrx * vl;
  car.vz = nfz * vf + nrz * vl;
  car.x += car.vx * dt;
  car.z += car.vz * dt;

  /* ── world boundary (free roam: only the edge of the map stops you) ── */
  const b = track.bounds;
  const bx0 = b.minX - WORLD_PAD;
  const bx1 = b.maxX + WORLD_PAD;
  const bz0 = b.minZ - WORLD_PAD;
  const bz1 = b.maxZ + WORLD_PAD;
  if (car.x < bx0 || car.x > bx1) {
    car.x = Math.max(bx0, Math.min(bx1, car.x));
    events.impact = Math.abs(car.vx);
    car.vx *= -0.3;
  }
  if (car.z < bz0 || car.z > bz1) {
    car.z = Math.max(bz0, Math.min(bz1, car.z));
    events.impact = Math.max(events.impact, Math.abs(car.vz));
    car.vz *= -0.3;
  }

  /* ── vertical: gravity, jumps, landings, water ── */
  const under = ground(car.x, car.z);
  const rest = restHeight(under);
  const wasInWater = car.waterDepth > 0.05;
  if (car.airborne) {
    car.vy -= GRAVITY * dt;
    car.y += car.vy * dt;
    car.airTime += dt;
    if (car.y <= rest) {
      const hit = -car.vy;
      car.y = rest;
      car.vy = 0;
      car.airborne = false;
      events.landed = car.airTime;
      // hard landings bleed speed; landing crossed-up throws you into a slide
      if (hit > 7) {
        events.impact = hit * 0.6;
        const keep = Math.max(0.72, 1 - (hit - 7) * 0.025);
        car.vx *= keep;
        car.vz *= keep;
      }
      const sideways = Math.abs(Math.atan2(car.vx * -Math.cos(car.yaw) + car.vz * Math.sin(car.yaw), Math.max(1, Math.abs(car.vx * Math.sin(car.yaw) + car.vz * Math.cos(car.yaw)))));
      if (sideways > 0.35) car.drifting = true;
    }
  } else {
    // follow the ground unless it falls away faster than gravity can pull the car down
    const ballistic = car.y + car.vy * dt - 0.5 * GRAVITY * dt * dt;
    if (rest < ballistic - 0.12 && speedOf(car) > 9) {
      car.airborne = true;
      car.airTime = 0;
      car.vy -= GRAVITY * dt;
      car.y = ballistic;
    } else {
      car.vy = Math.max(-30, Math.min(30, (rest - car.y) / dt));
      car.y = rest;
    }
  }
  car.waterDepth = car.airborne ? 0 : Math.max(0, under.water - under.h);
  if (!wasInWater && car.waterDepth > 0.05) events.splash = speedOf(car);

  /* ── telemetry ── */
  const fwdNow = car.vx * Math.sin(car.yaw) + car.vz * Math.cos(car.yaw);
  car.speed = fwdNow;
  car.slip = slip;
  const absNow = Math.abs(fwdNow);
  let g = 1;
  while (g < 5 && absNow > (GEAR_TOPS[g - 1] ?? MAX_SPEED)) g++;
  car.gear = g;
  const lo = g === 1 ? 0 : (GEAR_TOPS[g - 2] ?? 0);
  const hi = GEAR_TOPS[g - 1] ?? MAX_SPEED;
  const raw = (absNow - lo) / Math.max(1, hi - lo);
  car.rpm = approach(car.rpm, Math.min(1, 0.18 + raw * 0.82 + (throttle && absNow < 1 ? 0.35 : 0)), 12, dt);
  car.lean = approach(car.lean, Math.max(-0.12, Math.min(0.12, -car.yawRate * absNow * 0.004)), 6, dt);
  return events;
};

export const speedOf = (car: CarState): number => Math.hypot(car.vx, car.vz);

/**
 * A physics backend for one car. The session calls `step` once per PHYSICS_DT; the backend
 * moves the car and writes every CarState field the rest of the game reads.
 */
export interface CarPhysics {
  /** Place the car at rest at (x, z) facing `yaw`. */
  place(car: CarState, x: number, z: number, yaw: number): void;
  step(car: CarState, input: InputState, driving: boolean): StepEvents;
  setChassis(spec: ChassisSpec): void;
}

/** The lightweight kinematic model (server-side bots, and before the 3D world exists). */
export class KinematicPhysics implements CarPhysics {
  constructor(
    private readonly track: Track,
    private readonly locator: TrackLocator,
    private spec: ChassisSpec,
    private ground: GroundSampler
  ) {}
  setGround(ground: GroundSampler): void {
    this.ground = ground;
  }
  setChassis(spec: ChassisSpec): void {
    this.spec = spec;
  }
  place(car: CarState, x: number, z: number, yaw: number): void {
    car.x = x;
    car.z = z;
    car.yaw = yaw;
    car.vx = car.vz = car.vy = car.yawRate = car.steer = 0;
    car.drifting = car.airborne = false;
    car.waterDepth = 0;
    car.y = restHeight(this.ground(x, z));
  }
  step(car: CarState, input: InputState, driving: boolean): StepEvents {
    return stepCar(car, input, this.track, this.locator, this.spec, driving, this.ground);
  }
}
