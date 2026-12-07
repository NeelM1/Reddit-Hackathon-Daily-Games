/**
 * Seeds each blueprint's starter record by searching drop placements with the real game physics.
 * Every result is a tower that settled and survived the 3-second stability check, so the seeded
 * silhouettes are honest, and par (75% of the seed) is known to be reachable.
 *
 *   npx tsx tools/seed.ts                 # all blueprints, merges into src/shared/seeds.json
 *   npx tsx tools/seed.ts 3 7 12          # only those blueprint numbers (1-based)
 *   npx tsx tools/seed.ts --shard 2/8     # every 8th blueprint starting at #3 (0-based shard)
 *
 * Shards write tools/out/seed-<no>.json; any run finishes by merging every file in tools/out.
 */
import { mkdirSync, readFileSync, readdirSync, writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { BLUEPRINTS, foundationTop, type Blueprint } from '../src/shared/blueprints';
import { CHECK_SECONDS, DROP_CLEARANCE, SETTLE_GRACE, SETTLE_SPEED, STEP_MS, Sim, quakeAt } from '../src/shared/physics';
import { SHAPES, shapeBottom, type PlacedBlock } from '../src/shared/shapes';

const OUT = fileURLToPath(new URL('./out/', import.meta.url));
const SEEDS = fileURLToPath(new URL('../src/shared/seeds.json', import.meta.url));

interface Drop {
  x: number;
  a: number;
}

const rng = (seed: number) => () => {
  seed = (seed + 0x6d2b79f5) | 0;
  let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
  t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
  return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
};

/** Same rule as the game: the block's lowest point starts DROP_CLEARANCE above the peak. */
export const dropY = (sim: Sim, bp: Blueprint, s: keyof typeof SHAPES, a: number): number => {
  const line = Math.max(sim.peak(), foundationTop(bp)) + DROP_CLEARANCE;
  return -line - shapeBottom(s, a);
};

const settle = (sim: Sim, maxSteps = 420): void => {
  for (let i = 0; i < maxSteps; i++) {
    sim.step();
    if (i > 50 && sim.maxSpeed() < 0.06) return;
  }
};

/** Replays drops in a fresh sim. Returns null if anything fell into the void. */
const replay = (bp: Blueprint, drops: Drop[]): Sim | null => {
  const sim = new Sim(bp);
  for (let k = 0; k < drops.length; k++) {
    const d = drops[k]!;
    const q = bp.queue[k]!;
    sim.addBlock(q.s, q.m, d.x, dropY(sim, bp, q.s, d.a), d.a);
    settle(sim);
    if (sim.lostCount() > 0) return null;
  }
  return sim;
};

/** The game's lock-in: 3 s with nothing lost. */
export const stable = (sim: Sim): boolean => {
  sim.setChecking(true);
  const steps = Math.round((CHECK_SECONDS * 1000) / STEP_MS);
  for (let i = 0; i < steps; i++) {
    sim.quake = quakeAt((i * STEP_MS) / 1000);
    sim.step();
    if (sim.lostCount() > 0) return false;
  }
  // the game also requires the tower to come to rest within the grace period
  for (let i = 0; i < Math.round((SETTLE_GRACE * 1000) / STEP_MS); i++) {
    if (sim.maxSpeed() < SETTLE_SPEED) break;
    sim.step();
    if (sim.lostCount() > 0) return false;
  }
  if (sim.maxSpeed() >= SETTLE_SPEED) return false;
  sim.setChecking(false);
  return sim.lostCount() === 0;
};

/** Penalty (metres) for blocks resting off-square, so seeded records read as built, not spilled. */
const untidy = (sim: Sim): number => {
  let p = 0;
  for (const b of sim.blocks) {
    const q = Math.PI / 2;
    const off = Math.abs(((b.body.angle % q) + q * 1.5) % q - q / 2);
    const isTri = b.s === 'tri' || b.s === 'wedge';
    p += isTri ? 0 : Math.max(0, off - 0.05) * 3;
  }
  return p;
};

const anglesFor = (s: keyof typeof SHAPES): number[] => {
  const rectLike = SHAPES[s].parts.length === 1 && SHAPES[s].parts[0]!.length === 4 && s !== 'trap';
  const D = Math.PI / 180;
  return rectLike ? [0, 90 * D, 0, 90 * D, 15 * D, -15 * D] : [0, 90 * D, 180 * D, -90 * D, 15 * D, -15 * D];
};

const search = (bp: Blueprint): { height: number; blocks: PlacedBlock[] } | null => {
  const rand = rng(bp.no * 7919);
  const BEAM = Number(process.env.BEAM ?? 6);
  const CANDS = Number(process.env.CANDS ?? 90);
  let beam: { drops: Drop[]; score: number }[] = [{ drops: [], score: 0 }];
  let best: { height: number; blocks: PlacedBlock[] } | null = null;
  let bestScore = -Infinity;

  for (let k = 0; k < bp.queue.length; k++) {
    const q = bp.queue[k]!;
    const angles = anglesFor(q.s);
    const next: { drops: Drop[]; score: number }[] = [];
    for (const state of beam) {
      for (let c = 0; c < CANDS; c++) {
        const x = Math.round((rand() * 12 - 6) * 10) / 10;
        const a = angles[Math.floor(rand() * angles.length)]!;
        const drops = [...state.drops, { x, a }];
        const sim = replay(bp, drops);
        if (!sim) continue;
        const wobble = sim.maxSpeed();
        next.push({ drops, score: sim.peak() - wobble * 2 - untidy(sim) });
      }
    }
    if (!next.length) break;
    next.sort((p, q2) => q2.score - p.score);
    // keep the best few, but skip near-duplicates so the beam stays diverse
    const kept: typeof next = [];
    for (const n of next) {
      if (kept.some((k2) => Math.abs(k2.score - n.score) < 0.05)) continue;
      kept.push(n);
      if (kept.length >= BEAM) break;
    }
    beam = kept;
    for (const st of beam) {
      const sim = replay(bp, st.drops);
      if (!sim || !stable(sim)) continue;
      const score = sim.peak() - untidy(sim);
      if (score > bestScore) {
        bestScore = score;
        best = { height: Math.round(sim.peak() * 10) / 10, blocks: sim.snapshot() };
      }
    }
    process.stdout.write(`  #${bp.no} step ${k + 1}: beam top ${beam[0]?.score.toFixed(2)} best ${best?.height ?? '-'}\n`);
  }
  return best;
};

const merge = (): void => {
  const seeds: unknown[] = JSON.parse(readFileSync(SEEDS, 'utf8')) as unknown[];
  while (seeds.length < BLUEPRINTS.length) seeds.push(null);
  for (const f of readdirSync(OUT)) {
    const m = /^seed-(\d+)\.json$/.exec(f);
    if (!m) continue;
    seeds[Number(m[1]) - 1] = JSON.parse(readFileSync(OUT + f, 'utf8')) as unknown;
  }
  writeFileSync(SEEDS, JSON.stringify(seeds));
  console.log(`merged into ${SEEDS}`);
};

const main = (): void => {
  mkdirSync(OUT, { recursive: true });
  const args = process.argv.slice(2);
  let pick: Blueprint[] = BLUEPRINTS;
  const si = args.indexOf('--shard');
  if (si >= 0) {
    const [i, n] = (args[si + 1] ?? '0/1').split('/').map(Number) as [number, number];
    pick = BLUEPRINTS.filter((_, k) => k % n === i);
  } else if (args.length) {
    const nos = new Set(args.map(Number));
    pick = BLUEPRINTS.filter((b) => nos.has(b.no));
  }
  if (args.includes('--merge')) return merge();
  for (const bp of pick) {
    const t = Date.now();
    const best = search(bp);
    const prev = (JSON.parse(readFileSync(SEEDS, 'utf8')) as ({ height: number } | null)[])[bp.no - 1] ?? null;
    if (prev && (!best || prev.height >= best.height)) {
      console.log(`#${bp.no} ${bp.name}: kept existing ${prev.height}m (found ${best?.height ?? '-'})`);
      continue;
    }
    writeFileSync(`${OUT}seed-${bp.no}.json`, JSON.stringify(best));
    console.log(`#${bp.no} ${bp.name}: ${best ? `${best.height}m` : 'NO STABLE TOWER'} in ${((Date.now() - t) / 1000).toFixed(0)}s`);
  }
  merge();
};

main();
