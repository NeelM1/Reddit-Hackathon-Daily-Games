import { ArrowRight, Gauge, Repeat } from 'lucide-react';
import { navigateTo } from '@devvit/web/client';
import { formatDayShort, formatTime } from '../../shared/date';
import type { Recap } from '../../shared/api';
import { game } from '../state/game';
import { useStore } from '../state/store';
import { Btn } from './Panel';
import { RankBadge } from './RankBadge';
import { RecapReplay } from './RecapReplay';

const Stats = ({ recap }: { recap: Recap }) => {
  const todayPostUrl = useStore(game.store, (s) => s.todayPostUrl);
  const nextUrl = recap.nextPostUrl ?? todayPostUrl;
  const tiles: Array<[string, string]> = [
    ['Total drives', recap.stats.drives.toLocaleString('en-US')],
    ['Finishes', recap.stats.finishes.toLocaleString('en-US')],
    ['Drifters', recap.stats.drifters.toLocaleString('en-US')],
    ['Metres drifted', recap.stats.driftMeters.toLocaleString('en-US')],
    ['Wrecks', recap.stats.wrecks.toLocaleString('en-US')],
    ['Resets', recap.stats.resets.toLocaleString('en-US')],
  ];
  return (
    <div className="flex h-full flex-col gap-3 overflow-y-auto p-4">
      <div>
        <div className="font-display text-xs font-bold tracking-[0.3em] text-arch">DAILY PADDOCK RECAP</div>
        <div className="font-display text-2xl font-bold uppercase tracking-wide text-white">
          Downshift #{recap.dayNumber} · {formatDayShort(recap.day)}
        </div>
      </div>
      {recap.podium.length > 0 ? (
        <ol className="flex flex-col gap-1.5">
          {recap.podium.map((p) => (
            <li key={p.rank} className="flex items-center gap-2 rounded-xl bg-white/[0.06] px-3 py-2 font-mono">
              <RankBadge rank={p.rank} />
              <span className="min-w-0 flex-1 truncate text-sm font-extrabold text-white">{p.username}</span>
              <span className="tabular text-sm font-extrabold text-go">{formatTime(p.timeMs)}</span>
            </li>
          ))}
        </ol>
      ) : (
        <p className="rounded-xl bg-white/[0.05] px-3 py-3 font-mono text-sm text-slate-400">No one finished. The canyon wins this round.</p>
      )}
      <div className="grid grid-cols-3 gap-1.5">
        {tiles.map(([label, value]) => (
          <div key={label} className="rounded-xl bg-white/[0.05] px-2 py-2 text-center">
            <div className="font-display text-[10px] font-bold uppercase tracking-wider text-slate-400">{label}</div>
            <div className="tabular font-mono text-base font-extrabold text-white">{value}</div>
          </div>
        ))}
      </div>
      {recap.grinder && (
        <div className="rounded-xl bg-orange-500/10 px-3 py-2 font-mono text-xs text-orange-200">
          <Repeat size={13} className="-mt-0.5 mr-1 inline" /> <b>Most Dedicated Grinder</b>: {recap.grinder.username} · {recap.grinder.attempts} attempts
        </div>
      )}
      {recap.topSpeed && (
        <div className="rounded-xl bg-cyan-500/10 px-3 py-2 font-mono text-xs text-cyan-200">
          <Gauge size={13} className="-mt-0.5 mr-1 inline" /> <b>Fastest trap</b>: {recap.topSpeed.username} · {Math.round(recap.topSpeed.mph)} mph
        </div>
      )}
      <div className="mt-auto grid grid-cols-2 gap-2 pt-1">
        <Btn onClick={() => game.setOverlay('none')}>DRIVE THIS TRACK</Btn>
        <Btn tone="go" disabled={!nextUrl} onClick={() => nextUrl && navigateTo(nextUrl)}>
          TODAY’S TRACK <ArrowRight size={16} strokeWidth={2.5} />
        </Btn>
      </div>
    </div>
  );
};

/** Finished days open here: the all-attempts swarm replay beside the day's stats. */
export const Paddock = () => {
  const recap = useStore(game.store, (s) => s.recap);
  const overlay = useStore(game.store, (s) => s.overlay);
  if (overlay !== 'paddock' || !recap) return null;
  return (
    <div className="absolute inset-0 z-30 flex flex-col bg-[#0b1220] sm:flex-row">
      <div className="relative min-h-0 flex-[1.4] sm:flex-1">
        <RecapReplay day={recap.day} />
      </div>
      <aside className="min-h-0 flex-1 border-t border-white/10 bg-gradient-to-b from-[#0b1220] to-[#2a1a10] sm:w-[23rem] sm:flex-none sm:border-l sm:border-t-0">
        <Stats recap={recap} />
      </aside>
    </div>
  );
};
