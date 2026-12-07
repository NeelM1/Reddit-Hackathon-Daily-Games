import { defineConfig, type Plugin } from 'vite';
import react from '@vitejs/plugin-react';
import tailwindcss from '@tailwindcss/vite';
import { fileURLToPath } from 'node:url';
import type { IncomingMessage } from 'node:http';
import { isPlayable, todayKey } from '../../src/shared/dates';
import { buildDay, keys, memoryStore, readPlay, readStreak, shareText, submit } from '../../src/shared/service';

/**
 * Local play harness: `npm run dev:local`, then open
 *   http://localhost:5321/game.html          as a logged-in Redditor (u/local_operator)
 *   http://localhost:5321/game.html?guest    logged out
 *   ...&date=YYYY-MM-DD                      any day since launch
 */
const store = memoryStore();
const USER = 't2_localdev';
const NAME = 'local_operator';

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

void (async () => {
  const t = todayKey();
  for (const [u, s] of [['a', 940], ['b', 610], ['c', 420], ['d', 0], ['e', 805]] as const) await store.zAdd(keys.scores(t), `t2_${u}`, s);
})();

const mockApi = (): Plugin => ({
  name: 'echo-mock-api',
  configureServer(server) {
    server.middlewares.use((req, res, next) => {
      if (!req.url?.startsWith('/api/')) return next();
      void (async () => {
        const url = new URL(req.url!, 'http://x');
        const send = (code: number, v: unknown) => {
          res.statusCode = code;
          res.setHeader('Content-Type', 'application/json');
          res.end(JSON.stringify(v));
        };
        const guest = (req.headers.referer ?? '').includes('guest');
        const uid = guest ? null : USER;
        const uname = guest ? null : NAME;
        if (url.pathname === '/api/day') {
          const q = url.searchParams.get('date');
          return send(200, await buildDay(store, isPlayable(q) ? q : todayKey(), uid, uname));
        }
        if (url.pathname === '/api/submit') {
          const b = await body(req);
          const out = await submit(store, isPlayable(b.date) ? b.date : todayKey(), uid, b.pings, b.pin);
          if (out.ok && out.res.flair) console.log('[mock flair]', out.res.flair);
          return out.ok ? send(200, out.res) : send(out.status, { type: 'error', message: out.message });
        }
        if (url.pathname === '/api/share') {
          if (!uid) return send(401, { type: 'error', message: 'Log in to post your result.' });
          const b = await body(req);
          const d = isPlayable(b.date) ? b.date : todayKey();
          const rec = await readPlay(store, d, uid);
          if (!rec) return send(400, { type: 'error', message: 'Finish the room first.' });
          console.log('[mock share]\n' + shareText(rec, (await readStreak(store, uid)).current));
          await store.set(keys.play(d, uid), JSON.stringify({ ...rec, shared: true }));
          return send(200, { type: 'ok', ok: true, message: 'Posted to the comments. (mock)' });
        }
        if (url.pathname === '/api/subscribe') {
          if (!uid) return send(401, { type: 'error', message: 'Log in to subscribe.' });
          await store.set(keys.subscribed(uid), '1');
          return send(200, { type: 'ok', ok: true, message: 'Subscribed to r/echolidar_dev. (mock)' });
        }
        send(404, { type: 'error', message: 'not found' });
      })();
    });
  },
});

export default defineConfig({
  root: fileURLToPath(new URL('../../src/client', import.meta.url)),
  plugins: [react(), tailwindcss(), mockApi()],
  server: { port: 5321, strictPort: true },
});
