/**
 * In-memory stand-in for the Devvit server so the webview can be played in a normal browser.
 * It runs the real shared logic (track generator, ghost codec, run validator) and fills the
 * board with autopilot bots that drove actual physics runs.
 */
import type { IncomingMessage, ServerResponse } from 'node:http';
import type { Plugin } from 'vite';
import { addDays, dayNumber, utcDayKey, type DayKey } from '../../src/shared/date';
import { decimateGhost, decodeGhost, encodeGhost } from '../../src/shared/ghost';
import { baseColor, CHASSIS, defaultLivery, sanitizeLivery, type Livery } from '../../src/shared/livery';
import { generateTrack } from '../../src/shared/track';
import { validatePartial, validateRun } from '../../src/shared/validate';
import type { GhostEntry, InitResponse, LeaderRow, Recap } from '../../src/shared/api';
import { runBot } from '../../src/shared/sim/bot';
import { runBotAttempt } from '../../src/shared/sim/bot';
import { mulberry32 } from '../../src/shared/rng';

type Run = { userId: string; username: string; timeMs: number; splits: [number, number, number]; mph: number; ghost: string };

const NAMES = ['xur', 'bendogcs', 'sidewaysSally', 'apex_andy', 'clutchkick', 'tandemTom', 'gravelgoblin', 'handbrakeHana', 'oversteerOli', 'kei_kaiju', 'wedgie', 'snapback', 'driftwood', 'lateralLou', 'rpmRita', 'zeroGrip', 'smokeShow', 'hairpinHal', 'cantedCam', 'boxyBoi', 'slideRule', 'tirefire', 'gearjammer', 'dustdevil'];

const days = new Map<DayKey, { runs: Map<string, Run>; drives: number; resets: number; wrecks: number; drift: number }>();
const liveries = new Map<string, Livery>();
const ME = { userId: 't2_localdev', username: 'you_localdev' };

const dayState = (day: DayKey) => {
  let d = days.get(day);
  if (d) return d;
  d = { runs: new Map(), drives: 0, resets: 0, wrecks: 0, drift: 0, archive: [] as Array<{ ghost: string; color: string; finished: boolean }> };
  days.set(day, d);
  const t0 = Date.now();
  NAMES.forEach((name, i) => {
    const userId = `t2_bot${i}`;
    const chassis = CHASSIS[i % CHASSIS.length]?.id ?? 'hatch';
    const base = defaultLivery(name);
    liveries.set(userId, { ...base, chassis });
    const r = runBot(day, chassis, { aggression: 0.2 + (i % 7) * 0.13, lookahead: 7 + (i % 4), wobble: (i % 5) * 0.6, seed: i * 7919 });
    if (!r) return;
    const frames = decodeGhost(r.ghost);
    const check = frames ? validateRun(generateTrack(day), frames, r.timeMs) : { ok: false as const, reason: 'decode' };
    if (!check.ok) {
      console.warn(`[mock] bot ${name} run rejected: ${check.reason}`);
      return;
    }
    d.runs.set(userId, { userId, username: name, timeMs: r.timeMs, splits: check.splitsMs, mph: r.topSpeedMph, ghost: r.ghost });
    d.drives += 3 + (i % 5);
    archiveRun(d, userId, r.ghost, true);
  });
  console.log(`[mock] ${day}: ${d.runs.size}/${NAMES.length} bot runs valid in ${Date.now() - t0}ms`);
  // the same crowd simulator the playtest uses: 2,000 attempts, finished and abandoned
  for (let n = 0; n < 2000; n++) {
    const rng = mulberry32(n * 2654435761);
    const reckless = rng.next() < 0.18;
    const style = { aggression: rng.range(0, reckless ? 1.4 : 0.9), lookahead: rng.range(5, 10), wobble: reckless ? rng.range(2, 5) : rng.range(0, 1.4), seed: n * 7919 };
    const userId = `t2_bot${n % NAMES.length}`;
    const a = runBotAttempt(day, CHASSIS[n % CHASSIS.length]?.id ?? 'hatch', style, rng.next() < 0.62 ? rng.range(3, 22) : null);
    if (!a) continue;
    d.drives++;
    archiveRun(d, userId, a.finished ? a.result.ghost : a.ghost, a.finished);
  }
  console.log(`[mock] ${day}: archived ${d.archive.length} attempts for the recap replay`);
  return d;
};

function archiveRun(d: { archive: Array<{ ghost: string; color: string; finished: boolean }> }, userId: string, ghost: string, finished: boolean): void {
  const frames = decodeGhost(ghost);
  if (!frames) return;
  d.archive.push({ ghost: encodeGhost(decimateGhost(frames, 3)), color: baseColor(liveryOf(userId)), finished });
}

const sorted = (day: DayKey): Run[] => [...dayState(day).runs.values()].sort((a, b) => a.timeMs - b.timeMs);
const row = (r: Run, i: number): LeaderRow => ({ rank: i + 1, userId: r.userId, username: r.username, timeMs: r.timeMs, topSpeedMph: r.mph });
const liveryOf = (id: string) => liveries.get(id) ?? defaultLivery(id);

const board = (day: DayKey) => {
  const list = sorted(day);
  const top = list.slice(0, 10).map(row);
  const mine = list.findIndex((r) => r.userId === ME.userId);
  const rivals = mine >= 0 ? list.slice(Math.max(0, mine - 1), mine + 2).map((r) => row(r, list.indexOf(r))) : [];
  return { list, top, rivals, mine };
};

const ghosts = (day: DayKey): GhostEntry[] =>
  sorted(day)
    .slice(0, 31)
    .map((r, i) => ({ userId: r.userId, username: r.username, rank: i + 1, timeMs: r.timeMs, livery: liveryOf(r.userId), ghost: r.ghost, self: r.userId === ME.userId }));

const recapFor = (day: DayKey): Recap => {
  const d = dayState(day);
  const list = sorted(day);
  return {
    day,
    dayNumber: dayNumber(day),
    stats: { drives: d.drives, finishes: list.length, resets: d.resets + 40, wrecks: d.wrecks + 12, driftMeters: Math.round(d.drift + 4210), drifters: list.length },
    podium: list.slice(0, 3).map((r, i) => ({ rank: i + 1, username: r.username, timeMs: r.timeMs, livery: liveryOf(r.userId) })),
    grinder: { username: NAMES[3] ?? 'bot', attempts: 57 },
    topSpeed: list[0] ? { username: list[0].username, mph: list[0].mph } : null,
    nextDay: addDays(day, 1),
    nextPostUrl: '/game.html',
  };
};

const readJson = (req: IncomingMessage): Promise<unknown> =>
  new Promise((resolve) => {
    let body = '';
    req.on('data', (c: Buffer) => (body += c.toString()));
    req.on('end', () => {
      try {
        resolve(JSON.parse(body || '{}'));
      } catch {
        resolve({});
      }
    });
  });

const send = (res: ServerResponse, data: unknown, status = 200) => {
  res.statusCode = status;
  res.setHeader('content-type', 'application/json');
  res.end(JSON.stringify(data));
};

export const mockApi = (): Plugin => ({
  name: 'downshift-mock-api',
  transformIndexHtml(html, ctx) {
    const url = new URL(ctx.originalUrl ?? '/', 'http://local');
    const day = url.searchParams.get('day') ?? utcDayKey();
    const ctxJson = JSON.stringify({ postData: { day }, userId: ME.userId, username: ME.username, postId: 't3_local' });
    // devvit injects globalThis.devvit in production; emulate it for local play
    return html.replace('<head>', `<head><script>window.devvit={context:${ctxJson}};</script>`);
  },
  configureServer(server) {
    server.middlewares.use(async (req, res, next) => {
      const url = new URL(req.url ?? '/', 'http://local');
      if (!url.pathname.startsWith('/api/')) return next();
      const pageDay = req.headers.referer ? new URL(req.headers.referer).searchParams.get('day') : null;
      const day: DayKey = url.searchParams.get('day') ?? pageDay ?? utcDayKey();
      const today = utcDayKey();
      const locked = day < today;
      const d = dayState(day);

      if (url.pathname === '/api/init') {
        const b = board(day);
        const me = d.runs.get(ME.userId);
        const init: InitResponse = {
          type: 'init', day, dayNumber: dayNumber(day), today, locked, loggedIn: true, userId: ME.userId, username: ME.username,
          livery: liveryOf(ME.userId),
          pb: me ? { timeMs: me.timeMs, splitsMs: me.splits, rank: b.mine + 1 } : null,
          streak: { count: 3, best: 5, lastDay: addDays(today, -1) },
          stats: { drives: d.drives, finishes: b.list.length, resets: d.resets, wrecks: d.wrecks, driftMeters: Math.round(d.drift), drifters: b.list.length },
          top: b.top, rivals: b.rivals, ghosts: url.searchParams.get('lite') ? [] : ghosts(day),
          recap: locked ? recapFor(day) : null, todayPostUrl: '/game.html', attemptsToday: 0,
          leaderSplitsMs: b.list[0]?.splits ?? null,
        };
        return send(res, init);
      }
      if (url.pathname === '/api/leaderboard') {
        const b = board(day);
        return send(res, { type: 'leaderboard', day, total: b.list.length, top: b.top, rivals: b.rivals, me: b.rivals.find((r) => r.userId === ME.userId) ?? null });
      }
      if (url.pathname === '/api/ghosts') return send(res, { type: 'ghosts', day, ghosts: ghosts(day) });
      if (url.pathname === '/api/run/start') {
        const body = await readJson(req);
        d.drives++;
        const delta = (body as { delta?: { resets?: number; wrecks?: number; driftMeters?: number } }).delta ?? {};
        d.resets += delta.resets ?? 0;
        d.wrecks += delta.wrecks ?? 0;
        d.drift += delta.driftMeters ?? 0;
        return send(res, { type: 'run-start', journeyId: `local-${Date.now()}`, attemptsToday: d.drives });
      }
      if (url.pathname === '/api/run/finish') {
        const body = (await readJson(req)) as { day: DayKey; timeMs: number; ghost: string; topSpeedMph: number };
        const frames = decodeGhost(body.ghost);
        const check = frames ? validateRun(generateTrack(body.day), frames, body.timeMs) : { ok: false as const, reason: 'bad-ghost' };
        console.log(`[mock] finish ${body.timeMs}ms → ${check.ok ? 'valid' : check.reason} (${body.ghost.length} chars)`);
        if (!check.ok) return send(res, { type: 'run-finish', accepted: false, reason: check.reason });
        archiveRun(d, ME.userId, body.ghost, true);
        const prev = d.runs.get(ME.userId);
        const isPB = !locked && (!prev || body.timeMs < prev.timeMs);
        if (isPB) d.runs.set(ME.userId, { userId: ME.userId, username: ME.username, timeMs: body.timeMs, splits: check.splitsMs, mph: body.topSpeedMph, ghost: body.ghost });
        const b = board(day);
        return send(res, {
          type: 'run-finish', accepted: true, ranked: !locked, timeMs: body.timeMs, splitsMs: check.splitsMs, isPB,
          previousPbMs: prev?.timeMs ?? null, pbSplitsMs: prev?.splits ?? null, rank: b.mine + 1, total: b.list.length,
          streak: { count: 4, best: 5, lastDay: today }, streakIncremented: !prev, top: b.top, rivals: b.rivals,
          leaderSplitsMs: b.list[0]?.splits ?? null,
        });
      }
      if (url.pathname === '/api/livery') {
        const body = (await readJson(req)) as { livery?: unknown };
        const l = sanitizeLivery(body.livery);
        if (!l) return send(res, { type: 'error', message: 'Invalid livery' }, 400);
        liveries.set(ME.userId, l);
        return send(res, { type: 'livery', livery: l });
      }
      if (url.pathname === '/api/run/abort') {
        const body = (await readJson(req)) as { ghost: string };
        const frames = decodeGhost(body.ghost);
        const ok = !locked && frames !== null && validatePartial(generateTrack(day), frames);
        if (ok) archiveRun(d, ME.userId, body.ghost, false);
        console.log(`[mock] abort → ${ok ? 'archived' : 'skipped'}`);
        return send(res, { type: 'run-abort', archived: ok });
      }
      if (url.pathname === '/api/recap/runs') {
        const cursor = Number(url.searchParams.get('cursor') ?? '0');
        const page = d.archive.slice(cursor, cursor + 350);
        const next = cursor + 350 >= d.archive.length ? 0 : cursor + 350;
        return send(res, {
          type: 'recap-runs', day, runs: page, cursor: next, total: cursor === 0 ? d.archive.length : 0,
          top: cursor === 0 ? ghosts(day).slice(0, 5) : [],
        });
      }
      if (url.pathname === '/api/share') {
        return send(res, { type: 'share', commentPosted: true, commentUrl: null, flair: '🏁 #4 Drifter • 19.204s', message: 'Run posted and flair updated! (local mock)' });
      }
      return send(res, { type: 'error', message: 'not found' }, 404);
    });
  },
});
