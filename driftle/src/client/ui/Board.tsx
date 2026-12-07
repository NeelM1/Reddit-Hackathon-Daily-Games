import { formatTime, msUntilRollover } from '../../shared/date';
import { Flag, RefreshCw, X } from 'lucide-react';
import { game } from '../state/game';
import { useStore } from '../state/store';
import { Leaderboard } from './Leaderboard';
import { Btn, Modal } from './Panel';

const countdown = (): string => {
  const ms = msUntilRollover();
  const h = Math.floor(ms / 3_600_000);
  const m = Math.floor((ms % 3_600_000) / 60_000);
  return `${h}h ${String(m).padStart(2, '0')}m`;
};

export const Board = () => {
  const top = useStore(game.store, (s) => s.top);
  const rivals = useStore(game.store, (s) => s.rivals);
  const total = useStore(game.store, (s) => s.total);
  const userId = useStore(game.store, (s) => s.userId);
  const pb = useStore(game.store, (s) => s.pb);
  const stats = useStore(game.store, (s) => s.stats);
  const locked = useStore(game.store, (s) => s.locked);
  const recap = useStore(game.store, (s) => s.recap);
  const attempts = useStore(game.store, (s) => s.attempts);
  const back = () => game.setOverlay(game.session.phase === 'finished' ? 'results' : 'none');
  return (
    <Modal onClose={back}>
      <div className="flex flex-col gap-3 overflow-y-auto p-4 sm:p-5">
        <div className="flex items-center justify-between">
          <div>
            <div className="font-mono text-[11px] font-bold tracking-[0.25em] text-arch">{locked ? 'FINAL STANDINGS' : 'LIVE LEADERBOARD'}</div>
            <div className="font-display text-xl font-bold uppercase tracking-wide text-white">Fastest drifters today</div>
          </div>
          <button type="button" aria-label="Close" onClick={back} className="h-10 w-10 rounded-xl bg-white/10 font-mono text-lg text-white hover:bg-white/15">
            <X size={18} className="mx-auto" />
          </button>
        </div>
        <div className="grid grid-cols-3 gap-1.5 text-center font-mono">
          <div className="rounded-xl bg-white/[0.05] py-2">
            <div className="text-[10px] font-bold tracking-widest text-slate-400">YOUR PB</div>
            <div className="tabular text-sm font-black text-white">{pb ? formatTime(pb.timeMs) : '—'}</div>
          </div>
          <div className="rounded-xl bg-white/[0.05] py-2">
            <div className="text-[10px] font-bold tracking-widest text-slate-400">ATTEMPTS</div>
            <div className="tabular text-sm font-black text-white">{attempts}</div>
          </div>
          <div className="rounded-xl bg-white/[0.05] py-2">
            <div className="text-[10px] font-bold tracking-widest text-slate-400">{locked ? 'DRIVES' : 'NEW TRACK IN'}</div>
            <div className="tabular text-sm font-black text-white">{locked ? stats.drives.toLocaleString('en-US') : countdown()}</div>
          </div>
        </div>
        <Leaderboard top={top} rivals={rivals} total={total} userId={userId} />
        <div className="grid grid-cols-2 gap-2">
          {recap ? <Btn onClick={() => game.setOverlay('paddock')}>
              <Flag size={15} /> PADDOCK RECAP
            </Btn> : <Btn onClick={() => void game.refreshBoard()}><RefreshCw size={15} /> REFRESH</Btn>}
          <Btn tone="go" onClick={() => game.retry()}>
            DRIVE
          </Btn>
        </div>
      </div>
    </Modal>
  );
};
