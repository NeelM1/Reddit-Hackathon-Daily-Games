import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import tailwindcss from '@tailwindcss/vite';
import { fileURLToPath } from 'node:url';

/**
 * Standalone web build (no Reddit): `npm run build:static` -> dist/static. Open game.html from any static
 * host; with no /api to talk to, the game runs the shared service in the page against localStorage.
 */
export default defineConfig({
  root: fileURLToPath(new URL('../../src/client', import.meta.url)),
  base: './',
  plugins: [react(), tailwindcss()],
  build: {
    outDir: fileURLToPath(new URL('../../dist/static', import.meta.url)),
    emptyOutDir: true,
    rollupOptions: {
      input: {
        index: fileURLToPath(new URL('../../src/client/game.html', import.meta.url)),
      },
    },
  },
});
