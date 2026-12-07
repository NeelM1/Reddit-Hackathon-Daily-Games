import { defineConfig, type Plugin } from 'vite';
import react from '@vitejs/plugin-react';
import tailwindcss from '@tailwindcss/vite';
import { fileURLToPath } from 'node:url';
import type { IncomingMessage } from 'node:http';
import { isPlayableSlot, currentSlot } from '../../src/shared/engine/dates';
import { applyPack, buildInit, keys, memoryStore, readPlay } from '../../src/shared/service';

/**
 * Local play harness: `npm run dev:local`, then open
 *   http://localhost:5312/game.html     the full game as a logged-in Redditor (u/local_packer)
 *   http://localhost:5312/splash.html   the inline feed card
 * Add ?guest to play the logged-out (localStorage) path. ?date=YYYY-MM-DD picks a day.
 */
const store = memoryStore();
const USER = 't2_localdev';
const NAME = 'local_packer';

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

// Seed a few rival packers so the leaderboard has company.
void (async () => {
  const today = currentSlot();
  for (const [n, ms] of [['tidy_traveller', 74_000], ['carryon_carl', 131_000], ['ziplock', 202_000]] as const) {
    await store.zAdd(keys.leaderboard(today), n, ms);
  }
})();

const mockApi = (): Plugin => ({
  name: 'stowaway-mock-api',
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
          const date = isPlayableSlot(q) ? q : currentSlot();
          return send(200, await buildInit(store, date, guest ? null : USER, guest ? null : NAME));
        }
        if (url.pathname === '/api/pack') {
          if (guest) return send(401, { type: 'error', message: 'Log in to lock in your pack.' });
          const b = await body(req);
          const date = isPlayableSlot(b.date) ? b.date : currentSlot();
          const out = await applyPack(store, date, USER, NAME, b.placements, b.elapsedMs);
          return out.ok ? send(200, out.res) : send(out.status, { type: 'error', message: out.message });
        }
        if (url.pathname === '/api/share') {
          const b = await body(req);
          const date = isPlayableSlot(b.date) ? b.date : currentSlot();
          const rec = await readPlay(store, date, USER);
          if (!rec) return send(400, { type: 'error', message: 'Pack your case first!' });
          await store.set(keys.play(date, USER), JSON.stringify({ ...rec, shared: true }));
          return send(200, { type: 'share', posted: true, message: 'Posted to the thread! (mock)' });
        }
        send(404, { type: 'error', message: 'not found' });
      })();
    });
  },
});

export default defineConfig({
  root: fileURLToPath(new URL('../../src/client', import.meta.url)),
  plugins: [react(), tailwindcss(), mockApi()],
  server: { port: 5312, strictPort: true },
});
