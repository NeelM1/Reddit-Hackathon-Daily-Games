import { scheduler } from '@devvit/web/server';
import { addDays, type DayKey } from '../../shared/date';
import { decodeGhost } from '../../shared/ghost';
import { CHASSIS } from '../../shared/livery';
import { mulberry32 } from '../../shared/rng';
import { runBotAttempt } from '../../shared/sim/bot';
import { finalizeDay } from './recap';
import { archiveAttempt, postIdForDay, recordStart, submitRun, type RunRecord } from './store';

/**
 * Playtest-only crowd simulator: fills a day with bot attempts driven through the real physics
 * (finished laps go on the leaderboard; abandoned ones join the recap swarm), then ends the day.
 * Runs as a chain of scheduler jobs so each request stays well under Devvit's 30 s limit.
 *
 * Bot display names contain a space, so they can never be a real Reddit username (no pings,
 * no flair on real accounts).
 */
const FIRST = ['Bot', 'Sim', 'Auto', 'Ghost'];
const LAST = [
  'Sally', 'Apex', 'Clutch', 'Tandem', 'Gravel', 'Hana', 'Oli', 'Kaiju', 'Wedge', 'Snap', 'Drift', 'Lou',
  'Rita', 'Grip', 'Smoke', 'Hal', 'Cam', 'Boxy', 'Slide', 'Tire', 'Gears', 'Dust', 'Nitro', 'Rally',
  'Kicker', 'Pivot', 'Lockup', 'Feint', 'Scandi', 'Brake', 'Rev', 'Torque', 'Camber', 'Toe', 'Lift', 'Flick',
];
export const BOT_COUNT = 60;
export const BATCH = 200;

const botName = (i: number): string => `${FIRST[i % FIRST.length] ?? 'Bot'} ${LAST[i % LAST.length] ?? 'Racer'}${i >= LAST.length ? ` ${Math.floor(i / LAST.length) + 1}` : ''}`;
const botId = (i: number): string => `t2_bot${i.toString(36)}`;

export type SeedJob = { day: DayKey; from: number; total: number };

/** Simulates attempts [from, from + count) and stores them. */
const seedBatch = async (day: DayKey, from: number, count: number): Promise<number> => {
  let stored = 0;
  const jobs: Array<() => Promise<void>> = [];
  for (let n = from; n < from + count; n++) {
    const rng = mulberry32(n * 2654435761);
    const bot = n % BOT_COUNT;
    const chassis = CHASSIS[bot % CHASSIS.length]?.id ?? 'hatch';
    // a few reckless bots wobble into walls; most drive tidily at varying pace
    const reckless = rng.next() < 0.18;
    const style = {
      aggression: rng.range(0, reckless ? 1.4 : 0.9),
      lookahead: rng.range(5, 10),
      wobble: reckless ? rng.range(2, 5) : rng.range(0, 1.4),
      seed: n * 7919,
    };
    const quitAfter = rng.next() < 0.62 ? rng.range(3, 22) : null;
    const attempt = runBotAttempt(day, chassis, style, quitAfter);
    if (!attempt) continue;
    const id = botId(bot);
    const name = botName(bot);
    jobs.push(async () => {
      await recordStart(day, id, name, { resets: attempt.finished ? 0 : 1, wrecks: reckless ? 1 : 0, driftMeters: rng.range(5, 60) });
      if (attempt.finished) {
        const r = attempt.result;
        const record: RunRecord = { u: name, t: r.timeMs, sp: r.splitsMs, v: r.topSpeedMph, g: r.gearSeconds, at: Date.now() };
        await submitRun(day, id, record, r.ghost, { resets: 0, wrecks: 0, driftMeters: r.driftMeters }, true);
        const frames = decodeGhost(r.ghost);
        if (frames) await archiveAttempt(day, id, frames, true);
      } else {
        const frames = decodeGhost(attempt.ghost);
        if (frames) await archiveAttempt(day, id, frames, false);
      }
      stored++;
    });
  }
  // modest parallelism keeps Redis round-trips from serialising the batch
  for (let i = 0; i < jobs.length; i += 20) await Promise.all(jobs.slice(i, i + 20).map((j) => j()));
  return stored;
};

export const startBotSeed = async (day: DayKey, total: number): Promise<void> => {
  await scheduler.runJob({ name: 'seed-bots', data: { day, from: 0, total }, runAt: new Date(Date.now() + 1000) });
};

/** Scheduler handler body: one batch, then either the next job or end-of-day. */
export const runSeedJob = async (job: SeedJob): Promise<void> => {
  const count = Math.min(BATCH, job.total - job.from);
  const t0 = Date.now();
  const stored = count > 0 ? await seedBatch(job.day, job.from, count) : 0;
  const next = job.from + count;
  console.log(`[bots] ${job.day}: attempts ${job.from}-${next - 1} stored ${stored} in ${Date.now() - t0}ms`);
  if (next < job.total) {
    await scheduler.runJob({ name: 'seed-bots', data: { day: job.day, from: next, total: job.total }, runAt: new Date(Date.now() + 1500) });
    return;
  }
  const recap = await finalizeDay(job.day, await postIdForDay(addDays(job.day, 1)));
  console.log(`[bots] ${job.day}: seeding done, day ended (${recap?.stats.drives ?? 0} drives)`);
};
