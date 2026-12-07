import { defineConfig, type Plugin } from 'vite';
import react from '@vitejs/plugin-react';
import tailwindcss from '@tailwindcss/vite';
import { fileURLToPath } from 'node:url';
import type { IncomingMessage } from 'node:http';
import { isPlayableDay, today } from '../../src/shared/dates';
import { isPractice } from '../../src/shared/puzzles';
import { applyGuess, applyHint, buildInit, flairText, keys, memoryStore, readPlay } from '../../src/shared/service';

/**
 * Local play harness: `npm run dev:local`, then open
 *   http://localhost:5371/splash.html   the feed card
 *   http://localhost:5371/game.html     the expanded game as u/local_drafter
 * Add ?guest for the logged-out (localStorage) path, ?key=YYYY-MM-DD or ?key=practice-3 for another sketch.
 */
const store = memoryStore();
const USER = 't2_localdev';
const NAME = 'local_drafter';

void (async () => {
  const k = keys.stats(today());
  for (const [f, n] of [['players', 42], ['wins', 23], ['g1', 1], ['g2', 4], ['g3', 7], ['g4', 6], ['g5', 5]] as const) await store.hIncrBy(k, f, n);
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

const pick = (raw: unknown) => (typeof raw === 'string' && (isPractice(raw) || isPlayableDay(raw)) ? raw : today());

const mockApi = (): Plugin => ({
  name: 'unprompt-mock-api',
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
          return send(200, await buildInit(store, pick(url.searchParams.get('key')), guest ? null : USER, guest ? null : NAME));
        }
        if (guest) return send(401, { type: 'error', message: 'Log in first.' });
        const b = await body(req);
        const key = pick(b.key);
        if (url.pathname === '/api/guess') {
          const out = await applyGuess(store, key, USER, b.text);
          if (!out.ok) return send(out.status, { type: 'error', message: out.message });
          if (out.res.play.status === 'won' && !isPractice(key)) out.res.flair = flairText(out.res.play.guesses.length, out.res.streak.current);
          return send(200, out.res);
        }
        if (url.pathname === '/api/hint') {
          const out = await applyHint(store, key, USER, b.which);
          if (!out.ok) return send(out.status, { type: 'error', message: out.message });
          return send(200, out.res);
        }
        if (url.pathname === '/api/share') {
          const rec = await readPlay(store, key, USER);
          if (!rec) return send(400, { type: 'error', message: 'Finish first.' });
          await store.set(keys.play(key, USER), JSON.stringify({ ...rec, shared: true }));
          return send(200, { type: 'message', ok: true, message: 'Posted to the comments. (mock)' });
        }
        if (url.pathname === '/api/subscribe') return send(200, { type: 'message', ok: true, message: 'Joined. (mock)' });
        send(404, { type: 'error', message: 'not found' });
      })();
    });
  },
});

export default defineConfig({
  root: fileURLToPath(new URL('../../src/client', import.meta.url)),
  plugins: [react(), tailwindcss(), mockApi()],
  server: { port: 5371, strictPort: true },
});
