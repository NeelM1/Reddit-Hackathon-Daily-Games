import * as CANNON from 'cannon-es';
import { GEAR_TOPS, MAX_SPEED, PHYSICS_DT } from '../../shared/tuning';
import { ROAD_HALF, SURFACE_SAND, WALL, WORLD_PAD, type Track, type TrackLocator } from '../../shared/track';
import type { ChassisSpec } from '../../shared/sim/chassis';
import type { InputState } from '../../shared/sim/input';
import type { CarPhysics, CarState, StepEvents } from '../../shared/sim/physics';
import type { TerrainGrid } from '../scene/terrain';

/**
 * Rigid-body car on cannon-es (MIT): a box chassis on a RaycastVehicle (four spring-damper
 * wheels with a friction-circle tyre model) driving on the terrain as a collision heightfield,
 * under normal gravity. Same structure as most web car games (pmndrs racing-game, three.js
 * vehicle demos): real suspension, real airtime, real weight transfer.
 *
 * Tuning targets "slightly hard": planted when driven cleanly, a little loose if you're greedy,
 * the handbrake drops rear grip into a catchable drift, and nothing steers in the air.
 */

const GRAVITY = 9.82;
const MASS = 160;
/** tyre friction coefficient (grip circle = suspension load × this) */
const GRIP = 2.35;
/** rear grip while the handbrake is held, as a share of normal grip: slides, but stays catchable */
const HANDBRAKE_GRIP = 0.6;
const SUSPENSION = { stiffness: 34, rest: 0.34, travel: 0.32, relax: 2.4, comp: 4.6, roll: 0.06 };
/** per-rear-wheel drive force by gear (N); acceleration ≈ 2F / m */
const GEAR_FORCE = [820, 660, 530, 430, 350];
/** brake impulse per wheel per step */
const BRAKE = 6.5;
const HANDBRAKE = 2.2;
const ENGINE_BRAKE = 0.35;
/** chassis box offset above the body origin = how far the centre of mass sits below the box centre */
const COM_LIFT = 0.42;

const SURFACE_GRIP = { asphalt: 1, sand: 0.86, dirt: 0.92, grass: 0.9 } as const;

export class CannonCarPhysics implements CarPhysics {
  private readonly world = new CANNON.World({ gravity: new CANNON.Vec3(0, -GRAVITY, 0) });
  private chassis: CANNON.Body | null = null;
  private vehicle: CANNON.RaycastVehicle | null = null;
  private spec: ChassisSpec;
  private halfHeight = 0.32;
  private wasAirborne = false;
  private airTime = 0;
  private lastVy = 0;

  constructor(
    private readonly track: Track,
    private readonly locator: TrackLocator,
    private readonly grid: TerrainGrid,
    spec: ChassisSpec
  ) {
    this.spec = spec;
    this.world.broadphase = new CANNON.SAPBroadphase(this.world);
    this.world.defaultContactMaterial.friction = 0.25;
    this.buildGround();
    this.buildVehicle();
  }

  /* ── world ── */

  private buildGround(): void {
    const { x0, z0, nx, nz, cell, heights } = this.grid;
    // cannon heightfields live in their local XY plane; rotate so local z is world up
    // padded to a square: cannon-es's heightfield raycast bounds both axes by data.length,
    // so a field deeper than it is wide silently drops rays (wheels fall through the world)
    const n = Math.max(nx, nz);
    const data: number[][] = [];
    for (let i = 0; i <= n; i++) {
      const col: number[] = [];
      const ii = Math.min(i, nx);
      for (let j = 0; j <= n; j++) col.push(heights[Math.max(0, nz - j) * (nx + 1) + ii] ?? 0);
      data.push(col);
    }
    const ground = new CANNON.Body({ mass: 0, shape: new CANNON.Heightfield(data, { elementSize: cell }) });
    ground.quaternion.setFromEuler(-Math.PI / 2, 0, 0);
    ground.position.set(x0, 0, z0 + nz * cell);
    this.world.addBody(ground);

    // edge of the map: four tall invisible walls
    const b = this.track.bounds;
    const cx = (b.minX + b.maxX) / 2;
    const cz = (b.minZ + b.maxZ) / 2;
    const hw = (b.maxX - b.minX) / 2 + WORLD_PAD;
    const hd = (b.maxZ - b.minZ) / 2 + WORLD_PAD;
    for (const [x, z, sx, sz] of [
      [cx - hw - 1, cz, 1, hd + 2],
      [cx + hw + 1, cz, 1, hd + 2],
      [cx, cz - hd - 1, hw + 2, 1],
      [cx, cz + hd + 1, hw + 2, 1],
    ] as const) {
      const wall = new CANNON.Body({ mass: 0, shape: new CANNON.Box(new CANNON.Vec3(sx, 80, sz)) });
      wall.position.set(x, 0, z);
      this.world.addBody(wall);
    }
  }

  private buildVehicle(): void {
    if (this.vehicle) this.vehicle.removeFromWorld(this.world);
    if (this.chassis) this.world.removeBody(this.chassis);
    const b = this.spec.body;
    const halfW = b.width / 2;
    const halfL = b.length / 2;
    this.halfHeight = 0.32;
    // the box sits above the body origin, so the centre of mass is low (no wheelies or easy rollovers)
    const chassis = new CANNON.Body({ mass: MASS });
    chassis.addShape(new CANNON.Box(new CANNON.Vec3(halfW, this.halfHeight, halfL)), new CANNON.Vec3(0, COM_LIFT, 0));
    chassis.angularDamping = 0.5;
    chassis.linearDamping = 0.02;
    const vehicle = new CANNON.RaycastVehicle({ chassisBody: chassis, indexRightAxis: 0, indexUpAxis: 1, indexForwardAxis: 2 });
    const axle = this.spec.wheelbase / 2;
    const wx = halfW - 0.18;
    const wheel = {
      radius: b.wheelRadius,
      directionLocal: new CANNON.Vec3(0, -1, 0),
      axleLocal: new CANNON.Vec3(-1, 0, 0),
      suspensionStiffness: SUSPENSION.stiffness,
      suspensionRestLength: SUSPENSION.rest,
      maxSuspensionTravel: SUSPENSION.travel,
      dampingRelaxation: SUSPENSION.relax,
      dampingCompression: SUSPENSION.comp,
      maxSuspensionForce: 100000,
      rollInfluence: SUSPENSION.roll,
      frictionSlip: GRIP * this.spec.grip,
      useCustomSlidingRotationalSpeed: true,
      customSlidingRotationalSpeed: -30,
    };
    for (const [x, z] of [
      [wx, axle],
      [-wx, axle],
      [wx, -axle],
      [-wx, -axle],
    ] as const) {
      vehicle.addWheel({ ...wheel, chassisConnectionPointLocal: new CANNON.Vec3(x, 0, z) });
    }
    vehicle.addToWorld(this.world);
    this.chassis = chassis;
    this.vehicle = vehicle;
  }

  setChassis(spec: ChassisSpec): void {
    if (spec === this.spec && this.vehicle) return;
    this.spec = spec;
    this.buildVehicle();
  }

  private groundAt(x: number, z: number): number {
    const { x0, z0, nx, nz, cell, heights } = this.grid;
    const fx = Math.max(0, Math.min(nx - 1e-3, (x - x0) / cell));
    const fz = Math.max(0, Math.min(nz - 1e-3, (z - z0) / cell));
    const i = Math.floor(fx);
    const j = Math.floor(fz);
    const u = fx - i;
    const v = fz - j;
    const at = (ii: number, jj: number) => heights[jj * (nx + 1) + ii] ?? 0;
    return (at(i, j) * (1 - u) + at(i + 1, j) * u) * (1 - v) + (at(i, j + 1) * (1 - u) + at(i + 1, j + 1) * u) * v;
  }

  /* ── CarPhysics ── */

  place(car: CarState, x: number, z: number, yaw: number): void {
    const chassis = this.chassis;
    if (!chassis) return;
    const g = this.groundAt(x, z);
    chassis.position.set(x, g + this.spec.body.wheelRadius + SUSPENSION.rest, z);
    chassis.quaternion.setFromEuler(0, yaw, 0);
    chassis.velocity.setZero();
    chassis.angularVelocity.setZero();
    for (let k = 0; k < 4; k++) {
      this.vehicle?.applyEngineForce(0, k);
      this.vehicle?.setBrake(BRAKE, k);
    }
    // let the springs settle so the car sits still on the grid
    for (let k = 0; k < 40; k++) this.world.step(PHYSICS_DT);
    chassis.velocity.setZero();
    chassis.angularVelocity.setZero();
    this.wasAirborne = false;
    this.airTime = 0;
    this.write(car, { up: false, down: false, left: false, right: false, brake: false }, false);
    car.vx = car.vz = car.vy = car.yawRate = car.steer = 0;
    car.drifting = false;
  }

  step(car: CarState, input: InputState, driving: boolean): StepEvents {
    const events: StepEvents = { impact: 0, splash: 0, landed: 0 };
    const chassis = this.chassis;
    const vehicle = this.vehicle;
    if (!chassis || !vehicle) return events;

    const q = chassis.quaternion;
    const fwd = q.vmult(new CANNON.Vec3(0, 0, 1));
    const vel = chassis.velocity;
    const vf = vel.x * fwd.x + vel.z * fwd.z;
    const speed = Math.hypot(vel.x, vel.z);
    const loc = this.locator.locate(chassis.position.x, chassis.position.z, car.trackIndex);
    const absLat = Math.abs(loc.lateral);
    const surface = absLat > WALL ? 'grass' : absLat > ROAD_HALF ? 'dirt' : this.track.surface[loc.index] === SURFACE_SAND ? 'sand' : 'asphalt';

    const throttle = driving && input.up;
    const reverse = driving && input.down;
    const handbrake = driving && input.brake;
    const steerInput = driving ? (input.left ? 1 : 0) - (input.right ? 1 : 0) : 0;

    // gearbox: drive force falls through the gears and fades out near top speed
    let gear = 1;
    while (gear < 5 && Math.abs(vf) > (GEAR_TOPS[gear - 1] ?? MAX_SPEED)) gear++;
    const top = MAX_SPEED * this.spec.top;
    const fade = Math.max(0, 1 - (Math.max(0, vf) / top) ** 3);
    let drive = 0;
    let brake = 0;
    if (throttle) drive = (GEAR_FORCE[gear - 1] ?? 470) * this.spec.accel * fade;
    else if (reverse) {
      if (vf > 1) brake = BRAKE;
      else drive = -650;
    } else brake = ENGINE_BRAKE;

    // speed-sensitive steering, eased like a real rack
    const maxSteer = this.spec.maxSteer * (0.32 + 0.68 / (1 + speed / 16));
    car.steer += (steerInput * maxSteer - car.steer) * (1 - Math.exp(-(steerInput === 0 ? 10 : 7) * PHYSICS_DT));

    const grip = GRIP * this.spec.grip * SURFACE_GRIP[surface];
    for (let k = 0; k < 4; k++) {
      const front = k < 2;
      const w = vehicle.wheelInfos[k];
      if (!w) continue;
      w.frictionSlip = !front && handbrake ? grip * HANDBRAKE_GRIP : grip;
      vehicle.setSteeringValue(front ? car.steer : 0, k);
      // cannon's raycast vehicle pushes along -forward for positive force
      vehicle.applyEngineForce(front ? 0 : -drive, k);
      vehicle.setBrake(!front && handbrake ? HANDBRAKE : brake, k);
    }

    // water / lava: wheels wading in it drag hard; once the body dips under, it floats
    const wl = this.grid.waterLevel;
    if (wl !== null) {
      const wade = wl - (chassis.position.y - this.spec.body.wheelRadius - SUSPENSION.rest);
      if (wade > 0) {
        const bottom = chassis.position.y + COM_LIFT - this.halfHeight;
        const sub = Math.max(0, Math.min(1.2, (wl - bottom) / (this.halfHeight * 2 + 0.3)));
        if (sub > 0) chassis.applyForce(new CANNON.Vec3(0, MASS * GRAVITY * 1.15 * sub, 0), chassis.position);
        const deep = Math.min(1, wade / 1.1);
        const k = Math.exp(-(0.5 + 2.2 * deep + 2.5 * sub) * PHYSICS_DT);
        vel.x *= k;
        vel.z *= k;
        vel.y *= Math.exp(-4 * sub * PHYSICS_DT);
      }
    }

    // drift stabiliser: past ~30 degrees of slide the yaw is damped, so a handbrake flick or a
    // greedy corner gives a holdable drift instead of a spin (the slide itself is untouched)
    const slip = Math.abs(car.slip);
    if (speed > 4 && slip > 0.5 && !car.airborne) {
      chassis.angularVelocity.y *= Math.exp(-7 * (slip - 0.5));
    }

    this.world.step(PHYSICS_DT);

    // safety: never exceed the validator's speed limit (steep downhills, crashes)
    const hs = Math.hypot(chassis.velocity.x, chassis.velocity.z);
    const cap = MAX_SPEED * 1.08;
    if (hs > cap) {
      chassis.velocity.x *= cap / hs;
      chassis.velocity.z *= cap / hs;
    }

    const prevWater = car.waterDepth > 0.05;
    this.write(car, input, handbrake);
    car.surface = surface;
    car.gear = gear;

    const airborne = car.airborne;
    if (airborne) this.airTime += PHYSICS_DT;
    if (this.wasAirborne && !airborne) {
      events.landed = this.airTime;
      if (-this.lastVy > 6) events.impact = -this.lastVy * 0.8;
      this.airTime = 0;
    }
    this.wasAirborne = airborne;
    this.lastVy = chassis.velocity.y;
    car.airTime = this.airTime;
    if (!prevWater && car.waterDepth > 0.05) events.splash = speed;
    return events;
  }

  /** Copies the rigid body into the CarState the rest of the game reads. */
  private write(car: CarState, input: InputState, handbrake: boolean): void {
    const chassis = this.chassis;
    const vehicle = this.vehicle;
    if (!chassis || !vehicle) return;
    const p = chassis.position;
    const q = chassis.quaternion;
    const fwd = q.vmult(new CANNON.Vec3(0, 0, 1));
    const v = chassis.velocity;
    car.x = p.x;
    car.z = p.z;
    // rendered car origin sits on the ground plane under the chassis
    car.y = p.y - this.spec.body.wheelRadius - SUSPENSION.rest * 0.75;
    car.yaw = Math.atan2(fwd.x, fwd.z);
    car.vx = v.x;
    car.vz = v.z;
    car.vy = v.y;
    car.yawRate = chassis.angularVelocity.y;
    car.orientation = [q.x, q.y, q.z, q.w];
    car.airborne = vehicle.wheelInfos.every((w) => !w.isInContact);
    const loc = this.locator.locate(p.x, p.z, car.trackIndex);
    car.trackIndex = loc.index;
    car.s = loc.s;
    car.lateral = loc.lateral;
    const vf = v.x * Math.sin(car.yaw) + v.z * Math.cos(car.yaw);
    const vl = v.x * -Math.cos(car.yaw) + v.z * Math.sin(car.yaw);
    car.speed = vf;
    car.slip = Math.atan2(vl, Math.max(1, Math.abs(vf)));
    const rearSliding = vehicle.wheelInfos.slice(2).some((w) => w.sliding);
    car.drifting = !car.airborne && Math.hypot(v.x, v.z) > 6 && (Math.abs(car.slip) > 0.2 || (rearSliding && Math.abs(car.slip) > 0.1));
    car.handbrake = handbrake;
    const wl = this.grid.waterLevel;
    car.waterDepth = wl === null ? 0 : Math.max(0, wl - (p.y - this.spec.body.wheelRadius - SUSPENSION.rest));
    // engine note
    const absF = Math.abs(vf);
    let g = 1;
    while (g < 5 && absF > (GEAR_TOPS[g - 1] ?? MAX_SPEED)) g++;
    const lo = g === 1 ? 0 : (GEAR_TOPS[g - 2] ?? 0);
    const hi = GEAR_TOPS[g - 1] ?? MAX_SPEED;
    const target = Math.min(1, 0.18 + ((absF - lo) / Math.max(1, hi - lo)) * 0.82 + (car.airborne && input.up ? 0.3 : 0));
    car.rpm += (target - car.rpm) * 0.2;
    car.lean = 0;
  }
}
