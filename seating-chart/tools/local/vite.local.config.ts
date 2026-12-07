import { defineConfig, type Plugin } from 'vite';
import react from '@vitejs/plugin-react';
import tailwindcss from '@tailwindcss/vite';
import { fileURLToPath } from 'node:url';
import type { IncomingMessage } from 'node:http';
import { currentDay, isPlayableDay } from '../../src/shared/dates';
import { applySolve, buildInit, flairFor, keys, memoryStore, readPlay } from '../../src/shared/service';

/**
 * Local harness: `npm run dev:local`, then open http://localhost:5357/game.html
 * Add ?guest to play logged out. Rival hosts are seeded so percentiles look real.
 */
const store = memoryStore();
const USER = 't2_localhost';
const NAME = 'local_host';

void (async () => {
  const d = currentDay();
  for (const [n, s] of [['tidy_tina', 50_042_000], ['chaos_carl', 90_095_000], ['ushers_union', 60_051_000], ['rsvp_ron', 70_080_000]] as const) {
    await store.zAdd(keys.board(d), n, s);
  }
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
  name: 'seating-mock-api',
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
        if (url.pathname === '/api/init') {
          const q = Number(url.searchParams.get('day'));
          const day = isPlayableDay(q) ? q : currentDay();
          return send(200, await buildInit(store, day, uid, guest ? null : NAME, 'seatingchartgame_dev'));
        }
        if (url.pathname === '/api/solve') {
          if (!uid) return send(401, { type: 'error', message: 'Log in to save your result.' });
          const b = await body(req);
          const day = isPlayableDay(b.day) ? b.day : currentDay();
          const out = await applySolve(store, day, uid, b, async (r, s) => flairFor(r, s));
          return out.ok ? send(200, out.res) : send(out.status, { type: 'error', message: out.message });
        }
        if (url.pathname === '/api/share') {
          const b = await body(req);
          const day = isPlayableDay(b.day) ? b.day : currentDay();
          const rec = await readPlay(store, day, USER);
          if (!rec) return send(400, { type: 'error', message: 'Seat everyone first!' });
          await store.set(keys.play(day, USER), JSON.stringify({ ...rec, shared: true }));
          return send(200, { type: 'share', posted: true, message: 'Posted to the comments. (mock)' });
        }
        if (url.pathname === '/api/subscribe') {
          await store.set(keys.sub(USER), '1');
          return send(200, { type: 'subscribe', ok: true });
        }
        send(404, { type: 'error', message: 'not found' });
      })();
    });
  },
});

export default defineConfig({
  root: fileURLToPath(new URL('../../src/client', import.meta.url)),
  plugins: [react(), tailwindcss(), mockApi()],
  server: { port: 5357, strictPort: true },
});
