import { defineConfig, type Plugin } from 'vite';
import { fileURLToPath } from 'node:url';
import type { IncomingMessage } from 'node:http';
import { applyGuess, buildState, memoryKV } from '../../src/shared/engine';
import { isPlayableDay, utcDayKey } from '../../src/shared/ladder';

/**
 * Local play harness: `npm run dev:local`, then open
 *   http://localhost:5311/game.html      today's ladder (as a logged-in player)
 *   http://localhost:5311/splash.html    the inline feed card
 * Add ?offline to the URL to play the logged-out (localStorage) path.
 */
const kv = memoryKV();
const USER = 't2_localdev';

const body = (req: IncomingMessage): Promise<Record<string, unknown>> =>
  new Promise((resolve) => {
    let s = '';
    req.on('data', (c) => (s += c));
    req.on('end', () => {
      try {
        resolve(JSON.parse(s || '{}'));
      } catch {
        resolve({});
      }
    });
  });

const mockApi = (): Plugin => ({
  name: 'reddle-mock-api',
  configureServer(server) {
    server.middlewares.use(async (req, res, next) => {
      if (!req.url?.startsWith('/api/')) return next();
      const url = new URL(req.url, 'http://x');
      const send = (code: number, v: unknown) => {
        res.statusCode = code;
        res.setHeader('Content-Type', 'application/json');
        res.end(JSON.stringify(v));
      };
      if ((req.headers.referer ?? '').includes('offline')) return send(503, { type: 'error', message: 'offline' });
      if (url.pathname === '/api/state') {
        const d = url.searchParams.get('day');
        return send(200, await buildState(kv, isPlayableDay(d) ? d : utcDayKey(), USER, true));
      }
      if (url.pathname === '/api/guess') {
        const b = await body(req);
        const d = isPlayableDay(b.day) ? b.day : utcDayKey();
        const r = await applyGuess(kv, d, USER, true, String(b.word ?? ''));
        return r.ok ? send(200, r.state) : send(422, { type: 'error', message: r.message });
      }
      if (url.pathname === '/api/share') return send(200, { type: 'share', posted: true, message: 'Result posted as a comment! (mock)' });
      send(404, { type: 'error', message: 'not found' });
    });
  },
});

export default defineConfig({
  root: fileURLToPath(new URL('../../src/client', import.meta.url)),
  plugins: [mockApi()],
  server: { port: 5311, strictPort: true },
});
