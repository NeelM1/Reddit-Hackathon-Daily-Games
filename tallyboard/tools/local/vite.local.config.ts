import { defineConfig, type Plugin } from 'vite';
import react from '@vitejs/plugin-react';
import tailwindcss from '@tailwindcss/vite';
import { fileURLToPath } from 'node:url';
import type { IncomingMessage } from 'node:http';
import { isPlayableDay, today } from '../../src/shared/dates';
import { applyDeclare, buildInit, flairText, keys, memoryStore, readPlay } from '../../src/shared/service';

/**
 * Local play harness: `npm run dev:local`, then open
 *   http://localhost:5361/splash.html   the feed card
 *   http://localhost:5361/game.html     the expanded game as u/local_counter
 * Add ?guest for the logged-out (localStorage) path, ?date=YYYY-MM-DD for another board.
 */
const store = memoryStore();
const USER = 't2_localdev';
const NAME = 'local_counter';

// Seed some rival results so the spread has company.
void (async () => {
  const k = keys.stats(today());
  for (const [f, n] of [['players', 31], ['p10', 9], ['p7', 11], ['p5', 6], ['p0', 5]] as const) await store.hIncrBy(k, f, n);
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
  name: 'tallyboard-mock-api',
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
        if (url.pathname === '/api/init') {
          const q = url.searchParams.get('date');
          const date = isPlayableDay(q) ? q : today();
          return send(200, await buildInit(store, date, guest ? null : USER, guest ? null : NAME));
        }
        if (guest) return send(401, { type: 'error', message: 'Log in first.' });
        const b = await body(req);
        const date = isPlayableDay(b.date) ? b.date : today();
        if (url.pathname === '/api/declare') {
          const out = await applyDeclare(store, date, USER, b.moves, b.pick, b.ms);
          if (!out.ok) return send(out.status, { type: 'error', message: out.message });
          if (out.res.play.points > 0) out.res.flair = flairText(out.res.play.points, out.res.streak.current);
          return send(200, out.res);
        }
        if (url.pathname === '/api/share') {
          const rec = await readPlay(store, date, USER);
          if (!rec) return send(400, { type: 'error', message: 'Declare first.' });
          await store.set(keys.play(date, USER), JSON.stringify({ ...rec, shared: true }));
          return send(200, { type: 'message', ok: true, message: 'Posted to the thread. (mock)' });
        }
        if (url.pathname === '/api/subscribe') return send(200, { type: 'message', ok: true, message: 'Subscribed. (mock)' });
        send(404, { type: 'error', message: 'not found' });
      })();
    });
  },
});

export default defineConfig({
  root: fileURLToPath(new URL('../../src/client', import.meta.url)),
  plugins: [react(), tailwindcss(), mockApi()],
  server: { port: 5361, strictPort: true },
});
