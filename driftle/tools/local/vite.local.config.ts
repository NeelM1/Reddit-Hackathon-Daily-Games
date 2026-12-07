import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import tailwind from '@tailwindcss/vite';
import { fileURLToPath } from 'node:url';
import { mockApi } from './mockApi';

/**
 * Local play harness: `npm run dev:local`, then open
 *   http://localhost:5199/game.html                 today's track
 *   http://localhost:5199/game.html?day=2026-11-17  an archived day (Paddock Recap)
 *   http://localhost:5199/splash.html               the inline feed card
 */
export default defineConfig({
  root: fileURLToPath(new URL('../../src/client', import.meta.url)),
  publicDir: fileURLToPath(new URL('../../public', import.meta.url)),
  plugins: [react(), tailwind(), mockApi()],
  server: { port: 5199, strictPort: true },
});
