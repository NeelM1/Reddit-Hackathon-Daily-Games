import './index.css';

import { StrictMode, useEffect } from 'react';
import { createRoot } from 'react-dom/client';
import { GameScene } from './scene/GameScene';
import { game } from './state/game';
import { useStore } from './state/store';
import { Board } from './ui/Board';
import { Garage } from './ui/Garage';
import { Hud } from './ui/Hud';
import { Paddock } from './ui/Paddock';
import { Results } from './ui/Results';

const Overlays = () => {
  const overlay = useStore(game.store, (s) => s.overlay);
  return (
    <>
      {overlay === 'results' && <Results />}
      {overlay === 'board' && <Board />}
      <Paddock />
      <Garage />
    </>
  );
};

const OfflineBanner = () => {
  const error = useStore(game.store, (s) => s.initError);
  if (!error) return null;
  return (
    <div className="absolute left-1/2 top-24 z-10 -translate-x-1/2 rounded-xl bg-amber-500/90 px-3 py-1.5 font-mono text-xs font-bold text-ink">
      Ghosts and leaderboard unavailable ({error}). You can still drive.
    </div>
  );
};

/**
 * The track is generated locally from the post's date, so the car is on the grid on the very
 * first frame. Ghosts, leaderboard and livery stream in from /api/init.
 */
export const App = () => {
  useEffect(() => game.mount(), []);
  return (
    <div className="relative h-full w-full overflow-clip">
      <GameScene />
      <Hud />
      <OfflineBanner />
      <Overlays />
    </div>
  );
};

// dev-only handle for local testing (`npm run dev:local`); stripped from production builds
if (import.meta.env.DEV) Reflect.set(window, '__downshift', game);

const root = document.getElementById('root');
if (root) {
  createRoot(root).render(
    <StrictMode>
      <App />
    </StrictMode>
  );
}
