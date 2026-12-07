import { defineConfig, type Plugin } from 'vite';
import { fileURLToPath } from 'node:url';
import type { IncomingMessage } from 'node:http';
import { caseInfo, dailyCase, KINDS, T } from '../../src/shared/artifacts';
import {
  boards, forge, getCase, getFake, keys, latestNum, markDaily, markFake, myFakes, nextFake, readFake, readPlay, registerCase, shareText, type Store,
} from '../../src/shared/service';

/**
 * Local play harness: `npm run dev:local`, then open
 *   http://localhost:5331/game.html     the full game as u/local_sleuth
 *   http://localhost:5331/splash.html   the inline feed card
 *   http://localhost:5331/lab.html      artifact lab (any kind/seed/flaws, with hit boxes)
 * Page params: ?as=name (another Redditor), ?guest (logged out), ?num=N (open case #N),
 * ?fake=<id> (pretend this is a community-forgery post).
 * Dev hooks: /api/dev/fakes?count=5 (bot forgeries), /api/dev/post (next case), /api/dev/licence.
 * Data lives in memory until restart. Starts with cases #1–#3.
 */

function memoryStore(): Store {
  const kv = new Map<string, string>();
  const z = new Map<string, Map<string, number>>();
  const hs = new Map<string, Map<string, string>>();
  const zs = (k: string) => z.get(k) ?? (z.set(k, new Map()), z.get(k)!);
  const hh = (k: string) => hs.get(k) ?? (hs.set(k, new Map()), hs.get(k)!);
  const sorted = (k: string, rev: boolean) => [...zs(k)].sort((a, b) => (rev ? b[1] - a[1] : a[1] - b[1]) || a[0].localeCompare(b[0]));
  return {
    get: async (k) => kv.get(k),
    set: async (k, v) => void kv.set(k, v),
    del: async (k) => void kv.delete(k),
    incrBy: async (k, by) => {
      const v = Number(kv.get(k) ?? 0) + by;
      kv.set(k, String(v));
      return v;
    },
    zAdd: async (k, m, s) => void zs(k).set(m, s),
    zIncrBy: async (k, m, by) => {
      const v = (zs(k).get(m) ?? 0) + by;
      zs(k).set(m, v);
      return v;
    },
    zScore: async (k, m) => zs(k).get(m),
    zRange: async (k, start, stop, rev) => {
      const all = sorted(k, !!rev);
      return all.slice(start, stop < 0 ? all.length + stop + 1 : stop + 1).map(([member, score]) => ({ member, score }));
    },
    zRevRank: async (k, m) => {
      const i = sorted(k, true).findIndex(([x]) => x === m);
      return i < 0 ? undefined : i;
    },
    zCard: async (k) => zs(k).size,
    hSet: async (k, f, v) => void hh(k).set(f, v),
    hGet: async (k, f) => hh(k).get(f),
    hIncrBy: async (k, f, by) => {
      const v = Number(hh(k).get(f) ?? 0) + by;
      hh(k).set(f, String(v));
      return v;
    },
    hGetAll: async (k) => Object.fromEntries(hh(k)),
  };
}

const store = memoryStore();
void (async () => {
  const day = 86400000;
  await registerCase(store, 1, Date.now() - 2 * day);
  await registerCase(store, 2, Date.now() - day);
  await registerCase(store, 3, Date.now() - 3600000);
})();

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

const seedFakes = async (count: number) => {
  const made = [];
  for (let i = 0; i < count; i++) {
    const kind = KINDS[i % 4]!;
    const userId = `t2_forger${i % 3}`;
    await store.set(keys.licensed(userId), '1');
    const defs = T(kind).flaws.filter((f) => !f.group);
    const n = 1 + (i % 2);
    const flaws = defs.slice(i % 3, i % 3 + n).map((f) => f.id);
    const r = await forge(store, userId, `forgerbot_${i % 3}`, { kind, seed: 1000 + i * 37 + Date.now() % 1000, flaws, title: i % 2 ? `Bot fake ${i + 1}` : '' });
    made.push(r[1]);
  }
  return made;
};

const mockApi = (): Plugin => ({
  name: 'forgery-mock-api',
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
        const reply = ([code, v]: [number, unknown]) => send(code, v);
        const guest = ref.searchParams.has('guest');
        const name = ref.searchParams.get('as') ?? 'local_sleuth';
        const userId = guest ? null : `t2_${name}`;
        const username = guest ? null : name;
        try {
          switch (u.pathname) {
            case '/api/boot': {
              const latest = await latestNum(store);
              const base = { latest, latestUrl: `http://localhost:5331/game.html?num=${latest}`, loggedIn: !!userId, username };
              const fake = ref.searchParams.get('fake');
              if (fake) {
                const f = await readFake(store, fake);
                return send(200, { ...base, type: 'fake', id: fake, forger: f?.authorName ?? null, kind: f?.kind ?? null });
              }
              const qn = Number(ref.searchParams.get('num'));
              const num = Number.isInteger(qn) && qn > 0 ? qn : latest;
              const info = caseInfo(dailyCase(num));
              const play = userId ? await readPlay(store, num, userId) : null;
              return send(200, { ...base, type: 'case', num, kind: info.kind, label: info.label, done: !!play?.done, score: play?.score ?? null, found: play?.found.length ?? 0 });
            }
            case '/api/case': return reply(await getCase(store, userId, username, Number(u.searchParams.get('num'))));
            case '/api/case/mark': {
              const b = await body(req);
              return reply(await markDaily(store, userId, username, Number(b.num), b));
            }
            case '/api/fake': return reply(await getFake(store, userId, u.searchParams.get('id') ?? ''));
            case '/api/fake/next': return reply(await nextFake(store, userId, (u.searchParams.get('skip') ?? '').split(',').filter(Boolean)));
            case '/api/fake/mark': {
              const b = await body(req);
              return reply(await markFake(store, userId, username, String(b.id ?? ''), b));
            }
            case '/api/forge': return reply(await forge(store, userId, username, await body(req)));
            case '/api/mine': return reply(await myFakes(store, userId));
            case '/api/boards': return reply(await boards(store, userId, Number(u.searchParams.get('num'))));
            case '/api/forge/post': {
              const b = await body(req);
              await store.set(keys.fakePost(String(b.id)), 't3_mock');
              return send(200, { url: `http://localhost:5331/game.html?fake=${b.id}`, message: 'Posted! (mock)' });
            }
            case '/api/share': {
              if (!userId) return send(401, { error: 'Log in to share.' });
              const b = await body(req);
              const play = await readPlay(store, Number(b.num), userId);
              if (!play?.done) return send(400, { error: 'Finish the case first.' });
              console.log(`[mock share] ${shareText(Number(b.num), play)}`);
              return send(200, { message: 'Posted to the comments! (mock)' });
            }
            case '/api/dev/fakes': return send(200, await seedFakes(Number(u.searchParams.get('count') ?? 5)));
            case '/api/dev/post': {
              const n = (await latestNum(store)) + 1;
              await registerCase(store, n);
              return send(200, { num: n, ...dailyCase(n) });
            }
            case '/api/dev/licence': {
              if (userId) await store.set(keys.licensed(userId), '1');
              return send(200, { ok: true });
            }
            case '/api/dev/answer': return send(200, dailyCase(Number(u.searchParams.get('num') ?? (await latestNum(store)))));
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
  server: { port: 5331, strictPort: true },
});
