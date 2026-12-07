import { useState } from 'react';
import { Check, Flame, MessageSquare, Paintbrush, RotateCcw, Share2, Trophy } from 'lucide-react';
import { navigateTo, showLoginPrompt, showShareSheet } from '@devvit/web/client';
import { formatDelta, formatTime } from '../../shared/date';
import { game } from '../state/game';
import { useStore } from '../state/store';
import { Leaderboard } from './Leaderboard';
import { Btn, Modal, Tabs } from './Panel';
import { sectorEmoji, sectorTimes, sectorTones, TONE_CLASS } from './sectors';

const REASONS: Record<string, string> = {
  'too-fast': 'That time is faster than physically possible on this track.',
  'out-of-bounds': 'The replay left the canyon.',
  shortcut: 'The replay skipped part of the road.',
  teleport: 'The replay jumped between frames.',
  'did-not-finish': 'The replay never crossed the finish arch.',
  'time-mismatch': 'The replay and the timer disagreed.',
  'finish-mismatch': 'The replay and the timer disagreed.',
  'bad-start': 'The replay did not start on the grid.',
  'bad-ghost': 'The replay was corrupted in transit.',
};

const Stat = ({ label, value, accent = false }: { label: string; value: string; accent?: boolean }) => (
  <div className="rounded-xl bg-white/[0.05] px-3 py-2">
    <div className="font-mono text-[10px] font-bold tracking-[0.18em] text-slate-400">{label}</div>
    <div className={`tabular truncate font-mono text-base font-black sm:text-lg ${accent ? 'text-go' : 'text-white'}`}>{value}</div>
  </div>
);

export const Results = () => {
  const finish = useStore(game.store, (s) => s.finish);
  const top = useStore(game.store, (s) => s.top);
  const rivals = useStore(game.store, (s) => s.rivals);
  const total = useStore(game.store, (s) => s.total);
  const loggedIn = useStore(game.store, (s) => s.loggedIn);
  const userId = useStore(game.store, (s) => s.userId);
  const locked = useStore(game.store, (s) => s.locked);
  const sharing = useStore(game.store, (s) => s.sharing);
  const shared = useStore(game.store, (s) => s.shared);
  const dayNumber = useStore(game.store, (s) => s.dayNumber);
  const leaderSplits = useStore(game.store, (s) => s.leaderSplitsMs);
  const todayPostUrl = useStore(game.store, (s) => s.todayPostUrl);
  const [tab, setTab] = useState<'result' | 'board'>('result');
  if (!finish) return null;

  const { run, server, error, pbBeforeMs } = finish;
  const accepted = server?.accepted === true ? server : null;
  const rejected = server?.accepted === false ? server : null;
  const pending = !server && !error;
  const delta = pbBeforeMs !== null ? run.timeMs - pbBeforeMs : null;
  const isPB = accepted ? accepted.isPB : delta === null || delta < 0;
  const ref = leaderSplits ?? accepted?.pbSplitsMs ?? null;
  const tones = sectorTones(run.splitsMs, ref);
  const sectors = sectorTimes(run.splitsMs);
  const rankLine = accepted?.ranked && accepted.rank > 0 ? `#${accepted.rank} of ${accepted.total.toLocaleString('en-US')}` : null;

  const shareText = [
    `Downshift #${dayNumber} 🏁 ${formatTime(run.timeMs)}${accepted?.ranked && accepted.rank ? ` (#${accepted.rank}/${accepted.total})` : ''}`,
    `Sectors ${sectorEmoji(tones)} · ${Math.round(run.topSpeedMph)} mph · ${run.driftMeters} m drifted`,
  ].join('\n');

  return (
    <Modal onClose={() => game.retry()}>
      <div className="flex flex-col gap-3 overflow-y-auto p-4 sm:p-5">
        <div className="flex items-start justify-between gap-3">
          <div>
            <div className="font-display text-xs font-bold tracking-[0.25em] text-arch">FINISH · DOWNSHIFT #{dayNumber}</div>
            <div className="tabular font-mono text-5xl font-black leading-tight text-white">{formatTime(run.timeMs)}</div>
          </div>
          <div className="flex flex-col items-end gap-1 pt-1">
            {isPB && (
              <span className="rounded-full bg-go px-2.5 py-1 font-mono text-[11px] font-black text-ink">
                {pbBeforeMs === null ? 'FIRST TIME SET' : 'NEW PB!'}
              </span>
            )}
            {delta !== null && (
              <span className={`tabular font-mono text-lg font-black ${delta < 0 ? 'text-go' : 'text-rose-400'}`}>
                {formatDelta(delta)}s
              </span>
            )}
          </div>
        </div>

        {accepted?.streakIncremented && accepted.streak.count > 1 && (
          <div className="anim-pop rounded-xl bg-orange-500/15 px-3 py-2 text-center font-mono text-sm font-black text-orange-300">
            <Flame size={16} className="mr-1 inline -mt-0.5" /> {accepted.streak.count}-day drift streak!
          </div>
        )}

        <Tabs
          tabs={[
            { id: 'result', label: 'RESULT' },
            { id: 'board', label: 'LIVE LEADERBOARD' },
          ]}
          value={tab}
          onChange={setTab}
        />

        {tab === 'result' ? (
          <>
            <div className="grid grid-cols-3 gap-1.5">
              {sectors.map((ms, i) => (
                <div key={i} className={`rounded-lg px-2 py-1.5 text-center ${TONE_CLASS[tones[i] ?? 'green']}`}>
                  <div className="font-mono text-[10px] font-black opacity-75">S{i + 1}</div>
                  <div className="tabular font-mono text-sm font-black">{(ms / 1000).toFixed(3)}</div>
                </div>
              ))}
            </div>
            <div className="grid grid-cols-2 gap-1.5">
              <Stat
                label="RANK · DRIFTERS"
                value={pending ? '…' : rankLine ?? (locked ? 'ARCHIVED' : loggedIn ? '—' : 'UNRANKED')}
                accent={Boolean(accepted?.isPB)}
              />
              <Stat label="TOP SPEED" value={`${Math.round(run.topSpeedMph)} mph`} />
              <Stat label="DRIFTED" value={`${run.driftMeters} m`} />
              <Stat label="PERSONAL BEST" value={formatTime(accepted?.isPB ? run.timeMs : Math.min(pbBeforeMs ?? run.timeMs, run.timeMs))} />
            </div>
            {rejected && (
              <div className="rounded-xl bg-rose-500/15 px-3 py-2 font-mono text-xs text-rose-200">
                Run not counted. {REASONS[rejected.reason] ?? rejected.reason}
              </div>
            )}
            {error && <div className="rounded-xl bg-amber-500/15 px-3 py-2 font-mono text-xs text-amber-200">Couldn’t reach the server: {error}</div>}
            {!loggedIn && (
              <div className="rounded-xl bg-white/[0.05] px-3 py-2 font-mono text-xs text-slate-300">
                Log in to put your time on the board and your car in everyone’s ghost swarm.
              </div>
            )}
          </>
        ) : (
          <Leaderboard top={top} rivals={rivals} total={total} userId={userId} />
        )}

        <div className="grid grid-cols-2 gap-2">
          <Btn tone="go" className="col-span-2 text-base" onClick={() => game.retry()}>
            <RotateCcw size={18} strokeWidth={2.5} /> QUICK RETRY <span className="opacity-60">(F)</span>
          </Btn>
          {loggedIn ? (
            <Btn
              tone="arch"
              disabled={sharing || shared || !accepted?.ranked}
              onClick={() => void game.share()}
              title="Posts a comment from your account with this run and sets your flair"
            >
              {shared ? (
                <>
                  <Check size={16} strokeWidth={3} /> POSTED
                </>
              ) : sharing ? (
                'POSTING…'
              ) : (
                <>
                  <MessageSquare size={16} strokeWidth={2.5} /> POST RUN
                </>
              )}
            </Btn>
          ) : (
            <Btn tone="arch" onClick={() => showLoginPrompt()}>
              LOG IN TO RANK
            </Btn>
          )}
          <Btn onClick={() => void showShareSheet({ title: `Downshift #${dayNumber}`, text: shareText })}>
            <Share2 size={16} strokeWidth={2.5} /> SHARE
          </Btn>
          <Btn onClick={() => game.setOverlay('garage')}>
            <Paintbrush size={16} strokeWidth={2.5} /> GARAGE
          </Btn>
          {locked && todayPostUrl ? (
            <Btn onClick={() => navigateTo(todayPostUrl)}>TODAY’S TRACK →</Btn>
          ) : (
            <Btn onClick={() => setTab(tab === 'board' ? 'result' : 'board')}>{tab === 'board' ? 'RESULT' : (
                <>
                  <Trophy size={16} strokeWidth={2.5} /> BOARD
                </>
              )}</Btn>
          )}
        </div>
        {loggedIn && accepted?.ranked && !shared && (
          <p className="text-center font-mono text-[10px] leading-snug text-slate-500">
            “Post run” comments on this post from your account and updates your subreddit flair.
          </p>
        )}
      </div>
    </Modal>
  );
};
