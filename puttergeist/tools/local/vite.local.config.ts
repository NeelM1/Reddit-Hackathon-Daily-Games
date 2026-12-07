import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import { fileURLToPath } from 'node:url';
import { mockApi } from './mockApi';

/**
 * Local play harness: `npm run dev:local`, then open
 *   http://localhost:5207/game.html                 today's hole
 *   http://localhost:5207/game.html?practice        the practice hole
 *   http://localhost:5207/game.html?day=2026-12-03  another day
 *   http://localhost:5207/splash.html               the inline feed card
 */
export default defineConfig({
  root: fileURLToPath(new URL('../../src/client', import.meta.url)),
  publicDir: fileURLToPath(new URL('../../public', import.meta.url)),
  plugins: [react(), mockApi()],
  server: { port: 5207, strictPort: true },
});
