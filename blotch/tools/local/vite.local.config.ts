import { defineConfig, type Plugin } from 'vite';
import { fileURLToPath } from 'node:url';
import type { IncomingMessage } from 'node:http';
import { OPEN_MS, isNum, startPlacements } from '../../src/shared/game';
import { ballot, flag, keys, lastClosed, latestNum, markResultSeen, mine, openBlotches, readMeta, registerBlotch, state, submit, top, vote, checkShareImage, type Store } from '../../src/shared/service';

/**
 * Local play harness: `npm run dev:local`, then open
 *   http://localhost:5321/game.html     the full game as u/local_doodler
 *   http://localhost:5321/splash.html   the inline feed card
 * Add ?as=name to play as another Redditor, ?guest to play logged out, ?num=N to open
 * Blotch #N (default: the newest). Starts with #1 closed and #2, #3 open.
 * Dev hooks: /api/dev/seed?count=5&num=2, /api/dev/post (next number), /api/dev/close?num=2.
 * Data lives in memory until restart.
 */

function memoryStore(): Store {
  const kv = new Map<string, string>();
  const z = new Map<string, Map<string, number>>();
  const hs = new Map<string, Map<string, string>>();
  const zs = (k: string) => z.get(k) ?? (z.set(k, new Map()), z.get(k)!);
  const sorted = (k: string, rev: boolean) => [...zs(k)].sort((a, b) => (rev ? b[1] - a[1] : a[1] - b[1]) || a[0].localeCompare(b[0]));
  return {
    get: async (k) => kv.get(k),
    set: async (k, v) => void kv.set(k, v),
    del: async (k) => void kv.delete(k),
    zAdd: async (k, m, s) => void zs(k).set(m, s),
    zIncrBy: async (k, m, by) => {
      const v = (zs(k).get(m) ?? 0) + by;
      zs(k).set(m, v);
      return v;
    },
    zScore: async (k, m) => zs(k).get(m),
    zRem: async (k, m) => void zs(k).delete(m),
    zRange: async (k, start, stop, rev) => {
      const all = sorted(k, !!rev);
      return all.slice(start, stop < 0 ? all.length + stop + 1 : stop + 1).map(([member, score]) => ({ member, score }));
    },
    zRevRank: async (k, m) => {
      const i = sorted(k, true).findIndex(([x]) => x === m);
      return i < 0 ? undefined : i;
    },
    zCard: async (k) => zs(k).size,
    hSet: async (k, f, v) => void (hs.get(k) ?? (hs.set(k, new Map()), hs.get(k)!)).set(f, v),
    hGetAll: async (k) => Object.fromEntries(hs.get(k) ?? []),
  };
}

const store = memoryStore();

const body = (req: IncomingMessage): Promise<Record<string, unknown>> =>
  new Promise((resolve) => {
    let s = '';
    req.on('data', (c: Buffer) => (s += c.toString()));
    req.on('end', () => {
      try {
        resolve(JSON.parse(s || '{}') as Record<string, unknown>);
      } catch {
        resolve({});
      }
    });
  });

const url = (num: number) => `http://localhost:5321/game.html?num=${num}`;
void (async () => {
  const day = 86400000;
  await registerBlotch(store, 1, Date.now() - 2 * day, Date.now() - day);
  await registerBlotch(store, 2, Date.now() - 3600000);
  await registerBlotch(store, 3, Date.now() - 600000);
})();

const seedBots = async (num: number, count: number) => {
  for (let i = 0; i < count; i++) {
    const strokes: number[][] = [];
    for (let j = 0; j < 5; j++) {
      const s: number[] = [];
      let x = 150 + Math.random() * 700, y = 150 + Math.random() * 700;
      for (let k = 0; k < 25; k++) {
        x = Math.min(990, Math.max(10, x + Math.random() * 40 - 20));
        y = Math.min(990, Math.max(10, y + Math.random() * 40 - 20));
        s.push(Math.round(x), Math.round(y));
      }
      strokes.push(s);
    }
    await submit(store, `t2_bot${Date.now()}${i}`, `doodlebot_${i}`, num, { num, title: `Bot doodle ${i + 1}`, placements: startPlacements(num), strokes });
  }
};

const mockApi = (): Plugin => ({
  name: 'blotch-mock-api',
  configureServer(server) {
    server.middlewares.use((req, res, next) => {
      if (!req.url?.startsWith('/api/')) return next();
      void (async () => {
        const u = new URL(req.url!, 'http://x');
        const ref = new URL(req.headers.referer ?? 'http://x/', 'http://x');
        const send = (code: number, v: unknown) => {
          res.statusCode = code;
          res.setHeader('Content-Type', 'application/json');
          res.end(JSON.stringify(v));
        };
        const guest = ref.searchParams.has('guest');
        const name = ref.searchParams.get('as') ?? 'local_doodler';
        const userId = guest ? null : `t2_${name}`;
        const username = guest ? null : name;
        const reply = ([code, v]: [number, unknown]) => send(code, v);
        // The open post's Blotch: ?num=N on the page URL, default the newest.
        const qn = Number(ref.searchParams.get('num'));
        const num = isNum(qn) ? qn : await latestNum(store);
        try {
          switch (u.pathname) {
            case '/api/state': {
              const [code, v] = await state(store, userId, username, num);
              const open = [];
              for (const m of await openBlotches(store)) open.push({ num: m.num, url: url(m.num), closes: m.closes, entered: userId ? !!(await store.get(keys.entry(m.num, userId))) : false });
              return send(code, { ...(v as object), openBlotches: open, lastClosed: await lastClosed(store), latestUrl: url(await latestNum(store)) });
            }
            case '/api/submit': return reply(await submit(store, userId, username, num, await body(req)));
            case '/api/ballot': return reply(await ballot(store, userId, num));
            case '/api/vote': return reply(await vote(store, userId, await body(req)));
            case '/api/flag': return reply(await flag(store, userId, await body(req)));
            case '/api/result-seen': return reply(await markResultSeen(store, userId, (await body(req)).num));
            case '/api/mine': return reply(await mine(store, userId));
            case '/api/top': return reply(await top(store, Number(u.searchParams.get('num'))));
            case '/api/share': {
              if (!userId) return send(401, { error: 'Log in to share.' });
              const b = await body(req);
              const bad = checkShareImage(b.image);
              if (bad) return send(400, { error: bad });
              await store.set(keys.shared(num, userId), 'mock');
              console.log(`[mock share] ${username} posted a ${(b.image as string).length}-char image to Blotch #${num}`);
              return send(200, { posted: true, message: 'Posted to the comments! (mock)' });
            }
            case '/api/dev/seed': {
              const target = Number(u.searchParams.get('num') ?? (await latestNum(store)));
              await seedBots(target, Number(u.searchParams.get('count') ?? 5));
              return send(200, { ok: true, num: target, players: await store.zCard(keys.pool(target)) });
            }
            case '/api/dev/post': {
              const next = (await latestNum(store)) + 1;
              await registerBlotch(store, next);
              return send(200, { ok: true, num: next, closesInHours: OPEN_MS / 3600000 });
            }
            case '/api/dev/close': {
              const target = Number(u.searchParams.get('num'));
              const m = await readMeta(store, target);
              if (!m) return send(404, { error: 'no such Blotch' });
              await registerBlotch(store, target, m.created, Date.now() - 1);
              return send(200, { ok: true, closed: target });
            }
          }
          send(404, { error: 'not found' });
        } catch (e) {
          console.error(e);
          send(500, { error: 'Something went wrong.' });
        }
      })();
    });
  },
});

export default defineConfig({
  root: fileURLToPath(new URL('../../src/client', import.meta.url)),
  plugins: [mockApi()],
  server: { port: 5321, strictPort: true },
});
