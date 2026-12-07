/**
 * The Cantilever simulation: a thin wrapper over Matter.js that both the game client and the
 * offline seeding tool run, so seeded records are towers the real game can stand up.
 *
 * Matter works in "units"; we keep the public API in metres and scale by U internally.
 */
import Matter from 'matter-js';
import type { Blueprint } from './blueprints';
import { MATERIALS, SHAPES, polyCentroid, type MaterialId, type PlacedBlock, type ShapeId, type Vec } from './shapes';

const { Bodies, Body, Composite, Constraint, Engine, Events, Sleeping } = Matter;

/** Matter units per metre. */
export const U = 20;
/** Fixed physics step (ms). Two steps per 60 Hz frame. */
export const STEP_MS = 1000 / 120;
/** A block is lost once its centre of mass is this far below the datum, or this far out sideways. */
export const LOST_DEPTH = 1.2;
export const LOST_SIDE = 13;
/** Blocks are dropped with their lowest point at least this far above the current peak. */
export const DROP_CLEARANCE = 0.5;
/** Stability check: length, shake frequency and peak strength (fraction of g). */
export const CHECK_SECONDS = 3;
export const QUAKE_HZ = 1.6;
export const QUAKE_PEAK = 0.12;
/** After the shake, the tower must come to rest (max speed, m/s) within this many extra seconds. */
export const SETTLE_SPEED = 0.6;
export const SETTLE_GRACE = 2;

/** Shake envelope over the check: eases in and out so it reads as a test, not a hit. */
export const quakeAt = (t: number): number => {
  const ramp = Math.min(1, t / 0.5, (CHECK_SECONDS - t) / 0.5);
  return Math.max(0, ramp) * QUAKE_PEAK;
};

export interface Impact {
  x: number;
  y: number;
  speed: number;
  mats: MaterialId[];
}

export interface LiveBlock {
  id: number;
  s: ShapeId;
  m: MaterialId;
  body: Matter.Body;
}

export interface SeesawState {
  body: Matter.Body;
  w: number;
  h: number;
}

const wind = (p: Vec[]): Vec[] => {
  let a = 0;
  for (let i = 0; i < p.length; i++) {
    const q = p[i]!;
    const r = p[(i + 1) % p.length]!;
    a += q.x * r.y - r.x * q.y;
  }
  return a < 0 ? [...p].reverse() : p;
};

const toUnits = (p: Vec[]): Vec[] => p.map((v) => ({ x: v.x * U, y: v.y * U }));

/** Matter body for a convex polygon given in world metres. */
const polyBody = (verts: Vec[], opts: Matter.IBodyDefinition): Matter.Body => {
  const w = wind(verts);
  const c = polyCentroid(w);
  return Bodies.fromVertices(c.x * U, c.y * U, [toUnits(w)], opts);
};

export class Sim {
  readonly engine: Matter.Engine;
  readonly blocks: LiveBlock[] = [];
  readonly seesaws: SeesawState[] = [];
  private nextId = 1;
  private impactSink: ((i: Impact) => void) | null = null;

  constructor(readonly bp: Blueprint) {
    this.engine = Engine.create({ enableSleeping: true, positionIterations: 10, velocityIterations: 8, constraintIterations: 4 });
    this.engine.gravity.y = 1;
    this.engine.gravity.scale = 0.0011;

    const world = this.engine.world;
    for (const f of bp.foundation) {
      if (f.kind === 'static') {
        Composite.add(world, polyBody(f.verts, { isStatic: true, friction: 0.9, frictionStatic: 1, restitution: 0, label: 'foundation' }));
      } else {
        const cy = -(f.top + f.h / 2);
        const plank = Bodies.rectangle(f.x * U, cy * U, f.w * U, f.h * U, {
          density: 0.0025,
          friction: 0.85,
          frictionStatic: 1,
          restitution: 0,
          label: 'seesaw',
        });
        const pin = Constraint.create({
          pointA: { x: f.x * U, y: -f.top * U },
          bodyB: plank,
          pointB: { x: 0, y: (f.h / 2) * U },
          length: 0,
          stiffness: 1,
          damping: 0.1,
        });
        Composite.add(world, [plank, pin]);
        this.seesaws.push({ body: plank, w: f.w, h: f.h });
      }
    }

    Events.on(this.engine, 'collisionStart', (ev) => {
      if (!this.impactSink) return;
      for (const pair of ev.pairs) {
        const a = pair.bodyA.parent;
        const b = pair.bodyB.parent;
        const rv = Math.hypot(a.velocity.x - b.velocity.x, a.velocity.y - b.velocity.y);
        // velocity is units per step; convert to m/s
        const speed = (rv / U) * (1000 / STEP_MS);
        if (speed < 0.6) continue;
        const sup = pair.collision.supports[0] ?? a.position;
        const mats = [a, b].map((x) => (x.plugin as { mat?: MaterialId }).mat).filter((m): m is MaterialId => m !== undefined);
        this.impactSink({ x: sup.x / U, y: sup.y / U, speed, mats });
      }
    });
  }

  onImpact(fn: (i: Impact) => void): void {
    this.impactSink = fn;
  }

  /** Drop a block with its centre of mass at (x, y) metres, angle a. */
  addBlock(s: ShapeId, m: MaterialId, x: number, y: number, a: number): LiveBlock {
    const mat = MATERIALS[m];
    const opts: Matter.IBodyDefinition = {
      density: mat.density,
      friction: mat.friction,
      frictionStatic: mat.frictionStatic,
      restitution: mat.restitution,
      frictionAir: 0.012,
      slop: 0.04,
    };
    const parts = SHAPES[s].parts.map((p) => polyBody(p, opts));
    const body = parts.length === 1 ? parts[0]! : Body.create({ ...opts, parts });
    body.plugin = { mat: m, shape: s };
    // Shape parts are centred on the COM, so the body's position is the COM; move it into place.
    Body.setPosition(body, { x: x * U, y: y * U });
    Body.setAngle(body, a);
    Composite.add(this.engine.world, body);
    const live: LiveBlock = { id: this.nextId++, s, m, body };
    this.blocks.push(live);
    return live;
  }

  /** Seconds simulated so far. */
  time = 0;
  /** Lateral shake as a fraction of gravity (the stability check's load test). 0 = off. */
  quake = 0;

  step(steps = 1): void {
    for (let i = 0; i < steps; i++) {
      if (this.quake > 0) {
        const k = this.quake * Math.sin(2 * Math.PI * QUAKE_HZ * this.time);
        const g = this.engine.gravity.scale * this.engine.gravity.y;
        for (const b of this.blocks) Body.applyForce(b.body, b.body.position, { x: b.body.mass * g * k, y: 0 });
        for (const s of this.seesaws) Body.applyForce(s.body, s.body.position, { x: s.body.mass * g * k, y: 0 });
      }
      Engine.update(this.engine, STEP_MS);
      this.time += STEP_MS / 1000;
    }
  }

  /** Stability check on/off: sleeping is suspended so the shake reaches every block. */
  setChecking(on: boolean): void {
    this.engine.enableSleeping = !on;
    if (on) this.wakeAll();
    else this.quake = 0;
  }

  /** Highest point of any placed block (metres above datum). 0 when nothing is placed. */
  peak(): number {
    let minY = Infinity;
    for (const b of this.blocks) {
      if (this.isLost(b)) continue;
      const parts = b.body.parts.length > 1 ? b.body.parts.slice(1) : b.body.parts;
      for (const p of parts) for (const v of p.vertices) minY = Math.min(minY, v.y);
    }
    return minY === Infinity ? 0 : Math.max(0, -minY / U);
  }

  isLost(b: LiveBlock): boolean {
    const p = b.body.position;
    return p.y / U > LOST_DEPTH || Math.abs(p.x / U) > LOST_SIDE;
  }

  lostCount(): number {
    let n = 0;
    for (const b of this.blocks) if (this.isLost(b)) n++;
    return n;
  }

  /** Fastest moving thing (m/s), blocks and seesaws. */
  maxSpeed(): number {
    let v = 0;
    const bodies = [...this.blocks.map((b) => b.body), ...this.seesaws.map((s) => s.body)];
    for (const b of bodies) {
      const lin = (Math.hypot(b.velocity.x, b.velocity.y) / U) * (1000 / STEP_MS);
      const ang = Math.abs(b.angularVelocity) * (1000 / STEP_MS) * 1.5;
      v = Math.max(v, lin, ang);
    }
    return v;
  }

  snapshot(): PlacedBlock[] {
    return this.blocks
      .filter((b) => !this.isLost(b))
      .map((b) => ({
        s: b.s,
        m: b.m,
        x: Math.round((b.body.position.x / U) * 1000) / 1000,
        y: Math.round((b.body.position.y / U) * 1000) / 1000,
        a: Math.round(b.body.angle * 10000) / 10000,
      }));
  }

  wakeAll(): void {
    for (const b of this.blocks) Sleeping.set(b.body, false);
    for (const s of this.seesaws) Sleeping.set(s.body, false);
  }

  /** Lowest surface (metres, y-down) directly below x at or under y, from blocks and foundation. */
  surfaceBelow(x: number, fromY: number, ignore?: Matter.Body): number | null {
    const bodies = Composite.allBodies(this.engine.world).filter((b) => b !== ignore && b.parent === b);
    for (let y = fromY; y <= 2; y += 0.05) {
      const pt = { x: x * U, y: y * U };
      for (const b of bodies) {
        const parts = b.parts.length > 1 ? b.parts.slice(1) : b.parts;
        for (const p of parts) if (Matter.Bounds.contains(p.bounds, pt) && Matter.Vertices.contains(p.vertices, pt)) return y;
      }
    }
    return null;
  }
}
