/**
 * In-memory stand-in for the Devvit server so the webview can be played in a normal browser.
 * It runs the real shared code (course generator, physics replay) and fills the board with
 * solver-bot golfers whose shot lists become the ghost swarm.
 */
import type { IncomingMessage, ServerResponse } from 'node:http';
import type { Plugin } from 'vite';
import { dayNumber, utcDayKey, type DayKey } from '../../src/shared/date';
import { buildCourse, builderPar, generateCourse, validateSpec, type Course, type HoleSpec } from '../../src/shared/course';
import { botRound, buildDistanceField } from '../../src/shared/sim/bot';
import { scoreOf, simulateRound, ticksToMs } from '../../src/shared/sim/physics';
import { decodeShots, encodeShots } from '../../src/shared/sim/track';
import { BUILDS_PER_DAY, type GhostEntry, type InitResponse, type LeaderRow, type PublishHoleResponse, type RoundFinishResponse } from '../../src/shared/api';

type Run = { userId: string; username: string; strokes: number; timeMs: number; score: number; shots: string };

const NAMES = ['puttputtpam', 'bogeyman_bob', 'windmill_wizard', 'acehunter', 'sandtrapsally', 'chipshot_chen', 'lipout_larry', 'birdiebrain', 'frogsplash', 'parfait_pat', 'roughrider', 'fore_score', 'gimme_gimme', 'bankshot_bea', 'tee_rex', 'cupcake_cal'];
const ME = { userId: 't2_localdev', username: 'you_localdev' };

/** boards: a day key, or h-<id> for a player hole posted in this session */
const days = new Map<string, { runs: Map<string, Run>; rounds: number; splashes: number; shared: boolean }>();
const holes = new Map<string, { spec: HoleSpec; author: string; at: number }>();
let builds = 0;

const courseFor = (key: string): Course => {
  const h = key.startsWith('h-') ? holes.get(key.slice(2)) : undefined;
  return h ? buildCourse(h.spec, key) : generateCourse(key);
};

const dayState = (day: string) => {
  let d = days.get(day);
  if (d) return d;
  d = { runs: new Map(), rounds: 0, splashes: 0, shared: false };
  days.set(day, d);
  // player holes start empty apart from the builder's own round
  if (day.startsWith('h-')) return d;
  const course = generateCourse(day);
  const field = buildDistanceField(course);
  const t0 = Date.now();
  NAMES.forEach((username, i) => {
    const shots = botRound(course, { skill: 0.25 + (i % 8) * 0.1, seed: i * 7919 + 13, think: 1.2 + (i % 5) * 0.5 }, field);
    const r = simulateRound(course, shots);
    if (!r.ok || !r.sunk) return;
    const userId = `t2_bot${i}`;
    d.runs.set(userId, { userId, username, strokes: r.strokes, timeMs: ticksToMs(r.endTick), score: scoreOf(r.strokes, r.endTick), shots: encodeShots(shots) });
    d.rounds += 2 + (i % 4);
    d.splashes += r.outcomes.filter((o) => o.splash).length;
  });
  console.log(`[mock] ${day} ${course.name}: ${d.runs.size} bot rounds in ${Date.now() - t0}ms`);
  return d;
};

const sorted = (day: string) => [...dayState(day).runs.values()].sort((a, b) => a.score - b.score);
const row = (r: Run, i: number): LeaderRow => ({ rank: i + 1, userId: r.userId, username: r.username, strokes: r.strokes, timeMs: r.timeMs });

const board = (day: string) => {
  const list = sorted(day);
  const mine = list.findIndex((r) => r.userId === ME.userId);
  return {
    list,
    top: list.slice(0, 10).map(row),
    rivals: mine >= 0 ? list.slice(Math.max(0, mine - 1), mine + 2).map((r) => row(r, list.indexOf(r))) : [],
    mine,
  };
};

const statsOf = (day: string) => {
  const d = dayState(day);
  const list = sorted(day);
  return {
    rounds: d.rounds,
    finishes: list.length,
    golfers: list.length,
    aces: list.filter((r) => r.strokes === 1).length,
    splashes: d.splashes,
    average: list.length ? Math.round((list.reduce((s, r) => s + r.strokes, 0) / list.length) * 10) / 10 : 0,
  };
};

const ghosts = (day: string): GhostEntry[] =>
  sorted(day).map((r, i) => ({ userId: r.userId, username: r.username, rank: i + 1, strokes: r.strokes, timeMs: r.timeMs, shots: r.shots, self: r.userId === ME.userId }));

const readJson = (req: IncomingMessage): Promise<Record<string, unknown>> =>
  new Promise((resolve) => {
    let body = '';
    req.on('data', (c: Buffer) => (body += c.toString()));
    req.on('end', () => {
      try {
        resolve(JSON.parse(body || '{}') as Record<string, unknown>);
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
  name: 'puttergeist-mock-api',
  transformIndexHtml(html, ctx) {
    const url = new URL(ctx.originalUrl ?? '/', 'http://local');
    const day = url.searchParams.get('day') ?? utcDayKey();
    const hole = url.searchParams.get('hole');
    const ctxJson = JSON.stringify({ postData: hole ? { hole } : { day }, userId: ME.userId, username: ME.username, postId: 't3_local', subredditName: 'puttergeistgolf_dev' });
    return html.replace('<head>', `<head><script>window.devvit={context:${ctxJson}};</script>`);
  },
  configureServer(server) {
    server.middlewares.use(async (req, res, next) => {
      const url = new URL(req.url ?? '/', 'http://local');
      if (!url.pathname.startsWith('/api/')) return next();
      const page = req.headers.referer ? new URL(req.headers.referer).searchParams : new URLSearchParams();
      const pageHole = page.get('hole');
      const day: string = pageHole && holes.has(pageHole) ? `h-${pageHole}` : (page.get('day') ?? utcDayKey());
      const hole = day.startsWith('h-') ? holes.get(day.slice(2)) : undefined;
      const today = utcDayKey();
      const locked = !hole && day < today;
      const d = dayState(day);
      const claimed = (req.method === 'GET' ? url.searchParams.get('board') : undefined) ?? undefined;
      if (claimed && claimed !== day) return send(res, { type: 'error', message: 'Wrong hole for this post' }, 400);

      if (url.pathname === '/api/init') {
        const b = board(day);
        const me = b.mine >= 0 ? b.list[b.mine] : undefined;
        const init: InitResponse = {
          type: 'init',
          board: day,
          hole: hole ? { id: day.slice(2), spec: hole.spec, author: hole.author, createdAt: hole.at } : null,
          buildsLeft: Math.max(0, BUILDS_PER_DAY - builds),
          day: hole ? today : day,
          dayNumber: dayNumber(hole ? today : day),
          today,
          locked,
          loggedIn: true,
          userId: ME.userId,
          username: ME.username,
          snoovatar: null,
          best: me ? { strokes: me.strokes, timeMs: me.timeMs, rank: b.mine + 1 } : null,
          streak: { count: 2, best: 4, lastDay: today },
          stats: statsOf(day),
          top: b.top,
          rivals: b.rivals,
          total: b.list.length,
          ghosts: url.searchParams.get('lite') ? [] : ghosts(day),
          todayPostUrl: '/game.html',
          attemptsToday: 0,
          shared: d.shared,
        };
        return send(res, init);
      }
      if (url.pathname === '/api/leaderboard') {
        const b = board(day);
        return send(res, { type: 'leaderboard', board: day, total: b.list.length, top: b.top, rivals: b.rivals });
      }
      if (url.pathname === '/api/round/start') {
        d.rounds++;
        return send(res, { type: 'round-start', attemptsToday: d.rounds });
      }
      if (url.pathname === '/api/round/finish') {
        const body = await readJson(req);
        if (body.board !== day) return send(res, { type: 'error', message: 'Wrong hole for this post' }, 400);
        const shots = decodeShots(body.shots);
        const result = shots ? simulateRound(courseFor(day), shots) : null;
        console.log(`[mock] finish ${String(body.shots)} → ${result ? `${result.reason} ${result.strokes} strokes @${result.endTick}` : 'bad'}`);
        if (!shots || !result || !result.ok) return send(res, { type: 'round-finish', accepted: false, reason: result?.reason ?? 'bad-shots' } satisfies RoundFinishResponse);
        d.splashes += result.outcomes.filter((o) => o.splash).length;
        const prev = d.runs.get(ME.userId);
        const score = scoreOf(result.strokes, result.endTick);
        const isPB = !locked && result.sunk && (!prev || score < prev.score);
        if (isPB) d.runs.set(ME.userId, { userId: ME.userId, username: ME.username, strokes: result.strokes, timeMs: ticksToMs(result.endTick), score, shots: encodeShots(shots) });
        const b = board(day);
        const resp: RoundFinishResponse = {
          type: 'round-finish',
          accepted: true,
          ranked: !locked,
          strokes: result.strokes,
          timeMs: ticksToMs(result.endTick),
          sunk: result.sunk,
          isPB,
          previous: prev ? { strokes: prev.strokes, timeMs: prev.timeMs } : null,
          rank: b.mine + 1,
          total: b.list.length,
          streak: { count: 3, best: 4, lastDay: today },
          streakIncremented: !prev,
          top: b.top,
          rivals: b.rivals,
          stats: statsOf(day),
        };
        return send(res, resp);
      }
      if (url.pathname === '/api/holes/publish') {
        const body = await readJson(req);
        const checked = validateSpec(body.spec);
        if (!checked.ok) return send(res, { type: 'error', message: checked.reason }, 400);
        if (checked.spec.par !== builderPar(checked.spec)) return send(res, { type: 'error', message: 'Par does not match the hole' }, 400);
        const shots = decodeShots(body.shots);
        const proof = shots ? simulateRound(buildCourse(checked.spec, 'draft'), shots) : null;
        if (!shots || !proof?.ok || !proof.sunk) return send(res, { type: 'error', message: 'Your test round did not drop. Hole it out once before posting.' }, 400);
        if (builds >= BUILDS_PER_DAY) return send(res, { type: 'error', message: `That's ${BUILDS_PER_DAY} holes today.` }, 429);
        builds++;
        const id = Math.random().toString(36).slice(2, 10);
        holes.set(id, { spec: checked.spec, author: ME.username, at: Date.now() });
        const st = dayState(`h-${id}`);
        st.runs.set(ME.userId, { userId: ME.userId, username: ME.username, strokes: proof.strokes, timeMs: ticksToMs(proof.endTick), score: scoreOf(proof.strokes, proof.endTick), shots: encodeShots(shots) });
        console.log(`[mock] published h-${id} "${checked.spec.name}" par ${checked.spec.par}, ${checked.spec.path.length} tiles, proof ${proof.strokes} strokes`);
        const resp: PublishHoleResponse = { type: 'hole-published', id, postId: `t3_${id}`, url: `/splash.html?hole=${id}`, asUser: true, buildsLeft: BUILDS_PER_DAY - builds };
        return send(res, resp);
      }
      if (url.pathname === '/api/share') {
        d.shared = true;
        return send(res, { type: 'share', commentPosted: true, commentUrl: null, flair: '⛳ #4 · 3 (-1)', message: 'Posted, and your flair is updated! (local mock)' });
      }
      return send(res, { type: 'error', message: 'not found' }, 404);
    });
  },
});
