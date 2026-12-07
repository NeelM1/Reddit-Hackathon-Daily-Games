import { defineConfig, type Plugin } from 'vite';
import { fileURLToPath } from 'node:url';
import { readFileSync } from 'node:fs';
import { PNG } from 'pngjs';
import type { IncomingMessage } from 'node:http';
import { POSE_IDS, SCENE_H, SCENE_W } from '../../src/shared/figure';
import { isNum } from '../../src/shared/game';
import { avatarFromPng } from '../../src/shared/avatar';
import {
  avatarFor, ballot, checkShareImage, finishFind, flag, keys, latestNum, openScenes, readMeta, registerScene, startFind, state, submit, top, type Store,
} from '../../src/shared/service';

/**
 * Local play harness: `npm run dev:local`, then open
 *   http://localhost:5347/game.html     the full game as u/local_hider
 *   http://localhost:5347/splash.html   the inline feed card
 * ?as=name plays as another Redditor, ?guest plays logged out, ?num=N opens scene #N.
 * ?avatar gives you the placeholder test avatar (real avatars come from Reddit). Starts with #1 closed and #2, #3 open. Dev hooks: /api/dev/seed?count=6&num=3,
 * /api/dev/post, /api/dev/close?num=3. Data lives in memory until restart.
 */
function memoryStore(): Store {
  const kv = new Map<string, string>();
  const z = new Map<string, Map<string, number>>();
  const hs = new Map<string, Map<string, string>>();
  const zs = (k: string) => z.get(k) ?? (z.set(k, new Map()), z.get(k)!);
  const hm = (k: string) => hs.get(k) ?? (hs.set(k, new Map()), hs.get(k)!);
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
    hIncrBy: async (k, f, by) => {
      const v = Number(hm(k).get(f) ?? 0) + by;
      hm(k).set(f, String(v));
      return v;
    },
    hSet: async (k, f, v) => void hm(k).set(f, v),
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

const url = (num: number) => `http://localhost:5347/game.html?num=${num}`;
void (async () => {
  const day = 86400000;
  await registerScene(store, 1, Date.now() - 2 * day, Date.now() - day);
  await registerScene(store, 2, Date.now() - 3600000);
  await registerScene(store, 3, Date.now() - 600000);
})();

/** Bots without a paint job are flat grey (a tiny PNG the client stretches over the body). */
const GREY = 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAIAAACQd1PeAAAADElEQVR4nGOor68HAAKgAU+9jSCOAAAAAElFTkSuQmCC';

const TEST_AVATAR = avatarFromPng(readFileSync(fileURLToPath(new URL('./test-avatar.png', import.meta.url))))!;

/** Fully transparent 1x1 PNG: an unpainted Snoo. */
const CLEAR = `data:image/png;base64,${PNG.sync.write(new PNG({ width: 1, height: 1 })).toString('base64')}`;

const seedBots = async (num: number, count: number, paint?: string) => {
  for (let i = 0; i < count; i++) {
    const userId = `t2_bot${Date.now()}${i}`;
    const avatar = false;
    if (avatar) await avatarFor(store, userId, async () => TEST_AVATAR);
    await submit(store, userId, `sneakybot_${i}`, num, {
      kind: avatar ? 'avatar' : 'snoo', yaw: (Math.random() - 0.5) * 2.4,
      pose: POSE_IDS[i % POSE_IDS.length], x: 100 + Math.random() * (SCENE_W - 200), y: 150 + Math.random() * (SCENE_H - 300),
      size: 90 + Math.random() * 160, rot: (Math.random() - 0.5) * 0.6, flip: Math.random() < 0.5,
      paint: paint ?? (avatar ? GREY : CLEAR), metal: Math.random() * 0.3, rough: Math.random(),
    });
  }
};

const mockApi = (): Plugin => ({
  name: 'blendin-mock-api',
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
        const name = ref.searchParams.get('as') ?? 'local_hider';
        const userId = guest ? null : `t2_${name}`;
        const username = guest ? null : name;
        const reply = ([code, v]: [number, unknown]) => send(code, v);
        const qn = Number(u.searchParams.get('num') ?? ref.searchParams.get('num'));
        const num = isNum(qn) ? qn : await latestNum(store);
        try {
          switch (u.pathname) {
            case '/api/state': {
              const [code, v] = await state(store, userId, username, num);
              const open = [];
              for (const m of await openScenes(store)) open.push({ num: m.num, url: url(m.num), closes: m.closes, hidden: userId ? !!(await store.get(keys.entry(m.num, userId))) : false });
              return send(code, { ...(v as object), openScenes: open });
            }
            case '/api/submit': return reply(await submit(store, userId, username, num, await body(req)));
            case '/api/avatar': {
              const none = !ref.searchParams.has('avatar');
              return send(200, { avatar: await avatarFor(store, none ? null : userId, async () => TEST_AVATAR) });
            }
            case '/api/ballot': return reply(await ballot(store, userId, num, u.searchParams.get('fresh') === '1'));
            case '/api/find-start': return reply(await startFind(store, userId, num, await body(req)));
            case '/api/find-result': return reply(await finishFind(store, userId, await body(req)));
            case '/api/flag': return reply(await flag(store, userId, await body(req)));
            case '/api/top': return reply(await top(store, num));
            case '/api/share': {
              if (!userId) return send(401, { error: 'Log in to share.' });
              const b = await body(req);
              const bad = checkShareImage(b.image);
              if (bad) return send(400, { error: bad });
              await store.set(keys.shared(num, userId), 'mock');
              console.log(`[mock share] ${username} posted a ${(b.image as string).length}-char image to scene #${num}`);
              return send(200, { posted: true, message: 'Posted to the comments! (mock)' });
            }
            case '/api/dev/seed': {
              const b = req.method === 'POST' ? await body(req) : {};
              await seedBots(num, Number(u.searchParams.get('count') ?? 6), typeof b.paint === 'string' ? b.paint : undefined);
              return send(200, { ok: true, num, hides: await store.zCard(keys.pool(num)) });
            }
            case '/api/dev/post': {
              const next = (await latestNum(store)) + 1;
              await registerScene(store, next);
              return send(200, { ok: true, num: next });
            }
            case '/api/dev/close': {
              const m = await readMeta(store, num);
              if (!m) return send(404, { error: 'no such scene' });
              await registerScene(store, num, m.created, Date.now() - 1);
              return send(200, { ok: true, closed: num });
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
  server: { port: 5347, strictPort: true },
});
