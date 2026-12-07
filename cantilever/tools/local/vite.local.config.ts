import { defineConfig, type Plugin } from 'vite';
import react from '@vitejs/plugin-react';
import tailwindcss from '@tailwindcss/vite';
import { fileURLToPath } from 'node:url';
import type { IncomingMessage } from 'node:http';
import { isPlayable, todayKey } from '../../src/shared/dates';
import { memoryStore } from '../../src/shared/memory';
import { buildDay, keys, lockIn, readArchive, readMe, readRecord, readStreak, recordAttempt, shareText } from '../../src/shared/service';

/**
 * Local play harness: `npm run dev:local`, then open
 *   http://localhost:5341/game.html     the full game as u/local_architect
 *   http://localhost:5341/splash.html   the feed card
 * Add ?guest to play logged out, ?date=YYYY-MM-DD for an archive day, ?play to skip the start card.
 */
const store = memoryStore();
const USER = 't2_localdev';
const NAME = 'local_architect';

void (async () => {
  const today = todayKey();
  for (const [n, s] of [
    ['plumb_bob', 7.4],
    ['corbel_kid', 9.8],
    ['keystone_kai', 11.2],
    ['gravity_gail', 5.1],
  ] as const)
    await store.zAdd(keys.board(today), n, s);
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

const mockApi = (): Plugin => ({
  name: 'cantilever-mock-api',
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
        const pick = (raw: unknown) => (isPlayable(raw) ? raw : todayKey());
        if (url.pathname === '/api/day') return send(200, await buildDay(store, pick(url.searchParams.get('date')), uid, uname));
        if (url.pathname === '/api/archive') return send(200, { type: 'archive', days: await readArchive(store, uid) });
        const b = await body(req);
        const date = pick(b.date);
        if (url.pathname === '/api/attempt') return send(200, { type: 'attempt', attempts: await recordAttempt(store, date, uid) });
        if (url.pathname === '/api/lock') {
          const out = await lockIn(store, date, uid, uname, b.blocks);
          if (!out.ok) return send(out.status, { type: 'error', message: out.message });
          if (out.flair) console.log('[mock flair]', out.flair);
          return send(200, out.res);
        }
        if (url.pathname === '/api/share') {
          if (!uid) return send(401, { type: 'error', message: 'Log in to post your tower.' });
          const me = await readMe(store, date, uid);
          if (me.best === null) return send(400, { type: 'error', message: 'Lock in a tower first.' });
          console.log('[mock share]\n' + shareText(date, me, await readRecord(store, date), await readStreak(store, uid)));
          await store.set(keys.me(date, uid), JSON.stringify({ ...me, shared: true }));
          return send(200, { type: 'share', posted: true, message: 'Posted to the comments. (mock)' });
        }
        if (url.pathname === '/api/subscribe') return send(200, { type: 'subscribe', ok: true, message: 'Subscribed. (mock)' });
        send(404, { type: 'error', message: 'not found' });
      })();
    });
  },
});

export default defineConfig({
  root: fileURLToPath(new URL('../../src/client', import.meta.url)),
  plugins: [react(), tailwindcss(), mockApi()],
  server: { port: 5341, strictPort: true },
});
