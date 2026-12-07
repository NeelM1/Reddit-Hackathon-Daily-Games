import './index.css';

import { StrictMode, useCallback, useEffect, useState } from 'react';
import { createRoot } from 'react-dom/client';
import type { DailyView, LeaderboardView, RoundView } from '../shared/types';
import { DailyPanel } from './components/DailyPanel';
import { LeaderboardPanel } from './components/LeaderboardPanel';
import { PartyPanel } from './components/PartyPanel';
import { PlayPanel } from './components/PlayPanel';
import { SubmitPanel } from './components/SubmitPanel';
import { trpc } from './trpc';
import { cn } from './utils';

type Tab = 'play' | 'daily' | 'transmit' | 'party' | 'leaderboard';

const TABS: { id: Tab; label: string }[] = [
  { id: 'play', label: 'Play' },
  { id: 'daily', label: 'Daily' },
  { id: 'transmit', label: 'Psychic' },
  { id: 'party', label: 'Party' },
  { id: 'leaderboard', label: 'Ranks' },
];

export const App = () => {
  const [username, setUsername] = useState<string | undefined>(undefined);
  const [postRound, setPostRound] = useState<RoundView | null>(null);
  const [feed, setFeed] = useState<RoundView[]>([]);
  const [daily, setDaily] = useState<DailyView | null>(null);
  const [leaderboard, setLeaderboard] = useState<LeaderboardView | null>(null);
  const [tab, setTab] = useState<Tab | null>(null);
  const [loaded, setLoaded] = useState(false);

  const refresh = useCallback(async () => {
    const [init, forPost, recent, today, board] = await Promise.all([
      trpc.init.get.query(),
      trpc.round.forPost.query(),
      trpc.round.feed.query({ limit: 25 }),
      trpc.daily.get.query(),
      trpc.leaderboard.get.query(),
    ]);
    setUsername(init.username);
    setPostRound(forPost);
    setFeed(recent);
    setDaily(today);
    setLeaderboard(board);
    setTab(
      (current) => current ?? (init.post.kind === 'daily' ? 'daily' : 'play')
    );
    setLoaded(true);
  }, []);

  useEffect(() => {
    const tick = () => {
      void refresh();
    };
    const initial = setTimeout(tick, 0);
    const id = setInterval(tick, 30000);
    return () => {
      clearTimeout(initial);
      clearInterval(id);
    };
  }, [refresh]);

  const goTransmit = () => setTab('transmit');

  return (
    <div className="starfield text-cream flex min-h-screen flex-col">
      <header className="flex items-center justify-between px-4 pt-3 pb-1">
        <h1 className="text-cream text-lg font-black">Common Frequency</h1>
        {daily && daily.streak > 0 && (
          <span className="text-band-two text-sm font-black tabular-nums">
            {daily.streak}-day streak
          </span>
        )}
      </header>
      <main className="mx-auto w-full max-w-xl flex-1 px-4 py-3 pb-24">
        {!loaded ? (
          <p className="text-cream-dim animate-pulse py-24 text-center font-bold">
            Tuning in…
          </p>
        ) : tab === 'daily' ? (
          <DailyPanel
            daily={daily}
            onRefresh={refresh}
            onTransmit={goTransmit}
          />
        ) : tab === 'transmit' ? (
          <SubmitPanel onSubmitted={refresh} />
        ) : tab === 'party' ? (
          <PartyPanel />
        ) : tab === 'leaderboard' ? (
          <LeaderboardPanel data={leaderboard} username={username} />
        ) : (
          <PlayPanel
            postRound={postRound}
            feed={feed}
            onRefresh={refresh}
            onTransmit={goTransmit}
          />
        )}
      </main>
      <nav className="bg-board fixed inset-x-0 bottom-0 grid grid-cols-5 border-t-2 border-[#12152e] pb-[env(safe-area-inset-bottom)]">
        {TABS.map((item) => (
          <button
            key={item.id}
            onClick={() => setTab(item.id)}
            className={cn(
              'min-h-12 cursor-pointer text-sm font-black transition-colors',
              (tab ?? 'play') === item.id
                ? 'bg-flame text-cream'
                : 'text-cream-dim hover:text-cream'
            )}
          >
            {item.label}
          </button>
        ))}
      </nav>
    </div>
  );
};

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <App />
  </StrictMode>
);
