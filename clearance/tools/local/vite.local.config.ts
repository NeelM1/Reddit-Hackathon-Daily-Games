import { defineConfig, type Plugin } from 'vite';
import react from '@vitejs/plugin-react';
import tailwindcss from '@tailwindcss/vite';
import { fileURLToPath } from 'node:url';
import type { IncomingMessage } from 'node:http';
import { isPlayable, currentSlot } from '../../src/shared/dates';
import { catalog } from '../../src/shared/catalog';
import { allBags } from '../../src/shared/catalog/bags';
import type { PublicTray } from '../../src/shared/types';
import { applyDecision, buildShift, keys, memoryStore, readPlay, readStreak, shareText } from '../../src/shared/service';

/**
 * Local play harness: `npm run dev:local`, then open
 *   http://localhost:5313/game.html     full game as a logged-in Redditor (u/local_screener)
 *   http://localhost:5313/splash.html   the inline feed card
 * Add ?guest to play logged out, ?date=YYYY-MM-DD to pick a shift.
 */
const store = memoryStore();
const USER = 't2_localdev';
const NAME = 'local_screener';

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
  const today = currentSlot();
  for (const [n, s] of [['eagle_eye_ed', 100], ['beltway_bea', 80], ['xray_xander', 60]] as const) await store.zAdd(keys.leaderboard(today), n, s);
})();

const mockApi = (): Plugin => ({
  name: 'clearance-mock-api',
  configureServer(server) {
    server.middlewares.use((req, res, next) => {
      if (req.url?.startsWith('/lab.html')) {
        const labPath = fileURLToPath(new URL('./lab.tsx', import.meta.url)).split(String.fromCharCode(92)).join('/');
        const html = `<!doctype html><html><head><meta charset="utf-8"/><title>Lab</title></head><body><div id="root"></div><script type="module" src="/@fs/${labPath.replace(/^\//, '')}"></script></body></html>`;
        void server.transformIndexHtml(req.url, html).then((h) => {
          res.setHeader('Content-Type', 'text/html');
          res.end(h);
        });
        return;
      }
      if (req.url?.startsWith('/api/lab')) {
        const ids = (new URL(req.url, 'http://x').searchParams.get('ids') ?? '').split(',').filter(Boolean);
        const cat = catalog();
        const defs = ids.map((id) => cat.byId.get(id)).filter((d) => d !== undefined);
        const bin = allBags().find((b) => b.kind === 'bin')!;
        const cols = Math.max(1, defs.length);
        const tray: PublicTray = {
          index: 0,
          bag: { name: bin.name, kind: bin.kind, w: bin.w, h: bin.h, layers: bin.layers, rot: 0 },
          items: defs.map((d, k) => ({ uid: String(k), name: d.name, w: d.w, h: d.h, layers: d.layers, facts: d.facts, ...(d.gauge ? { gauge: d.gauge } : {}), x: 40 + ((k + 0.5) * 520) / cols, y: 187, rot: d.w > d.h * 1.5 ? 90 : 0 })),
        };
        res.setHeader('Content-Type', 'application/json');
        res.end(JSON.stringify(tray));
        return;
      }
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
        if (url.pathname === '/api/shift') {
          const q = url.searchParams.get('date');
          const date = isPlayable(q) ? q : currentSlot();
          return send(200, await buildShift(store, date, uid, uname));
        }
        if (url.pathname === '/api/tray/decide') {
          const b = await body(req);
          const date = isPlayable(b.date) ? b.date : currentSlot();
          const out = await applyDecision(store, date, uid, uname, b.trayIndex, b.action, b.confiscatedItemIds);
          return out.ok ? send(200, out.res) : send(out.status, { type: 'error', message: out.message });
        }
        if (url.pathname === '/api/share') {
          if (guest) return send(401, { type: 'error', message: 'Log in to post your shift report.' });
          const b = await body(req);
          const date = isPlayable(b.date) ? b.date : currentSlot();
          const rec = await readPlay(store, date, USER);
          if (!rec?.completedAt) return send(400, { type: 'error', message: 'Finish your shift first!' });
          const streak = await readStreak(store, USER);
          console.log('[mock share]', shareText(date, rec.results, streak.current));
          await store.set(keys.play(date, USER), JSON.stringify({ ...rec, shared: true }));
          return send(200, { type: 'share', posted: true, message: 'Shift report posted! (mock)' });
        }
        send(404, { type: 'error', message: 'not found' });
      })();
    });
  },
});

export default defineConfig({
  root: fileURLToPath(new URL('../../src/client', import.meta.url)),
  plugins: [react(), tailwindcss(), mockApi()],
  server: { port: 5313, strictPort: true },
});
