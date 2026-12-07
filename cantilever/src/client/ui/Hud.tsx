import { RotateCcw, RotateCw, Volume2, VolumeX, RefreshCcw } from 'lucide-react';
import type { Blueprint } from '../../shared/blueprints';
import { BUILD_SECONDS, type GameView } from '../game/engine';
import { ShapeIcon } from './bits';

const SW = 1.75;

export const Hud = ({
  bp,
  day,
  view,
  muted,
  onMute,
  onReset,
}: {
  bp: Blueprint;
  day: number;
  view: GameView;
  muted: boolean;
  onMute: () => void;
  onReset: () => void;
}) => {
  const left = view.total - view.placed;
  const timeFrac = view.phase === 'build' ? view.timeLeft / BUILD_SECONDS : view.phase === 'idle' ? 1 : 0;
  const low = view.phase === 'build' && view.timeLeft <= 10;
  return (
    <header className="relative z-10 flex h-[44px] shrink-0 items-center gap-2 border-b-[1.5px] border-ink bg-sheet pl-3 pr-1">
      <div className="min-w-0 flex-1 leading-none">
        <div className="num text-[10px] text-ink-faint">Day {day}</div>
        <div className="truncate text-[14px] font-semibold">
          {String(bp.no).padStart(2, '0')} // {bp.name}
        </div>
      </div>
      <div className="flex items-baseline gap-1 border-x-[1.5px] border-rule px-3" aria-label="Tower height">
        <span className="num text-[20px] font-semibold leading-none">{view.peak.toFixed(1)}</span>
        <span className="num text-[11px] text-ink-soft">m</span>
      </div>
      <div className="num w-[44px] text-center text-[13px] font-semibold leading-none" aria-label="Blocks left">
        {left}/{view.total}
        <div className="mt-[3px] text-[9px] font-medium text-ink-faint">blocks</div>
      </div>
      <button type="button" className="btn btn-flat !px-0" onClick={onMute} aria-label={muted ? 'Unmute' : 'Mute'}>
        {muted ? <VolumeX size={19} strokeWidth={SW} /> : <Volume2 size={19} strokeWidth={SW} />}
      </button>
      <button type="button" className="btn btn-flat !px-0" onClick={onReset} aria-label="Restart attempt" disabled={view.phase === 'idle'}>
        <RefreshCcw size={18} strokeWidth={SW} />
      </button>
      {/* build clock: a brass rule draining along the bottom edge */}
      <div className="absolute bottom-[-1.5px] left-0 h-[3px] bg-brass transition-[width] duration-100 ease-linear" style={{ width: `${timeFrac * 100}%`, background: low ? 'var(--color-terra)' : undefined }} />
    </header>
  );
};

export const ControlBar = ({
  bp,
  view,
  onRotate,
  onDrop,
  onLock,
}: {
  bp: Blueprint;
  view: GameView;
  onRotate: (d: 1 | -1) => void;
  onDrop: () => void;
  onLock: () => void;
}) => {
  const next = bp.queue.slice(view.queueIndex + 1, view.queueIndex + 3);
  const building = view.phase === 'build';
  const timer = Math.ceil(view.timeLeft);
  return (
    <footer className="relative z-10 flex h-[56px] shrink-0 items-center gap-[6px] border-t-[1.5px] border-ink bg-sheet px-2">
      <div className="flex min-w-0 items-center gap-1 pr-1" aria-label="Next blocks">
        <div className="flex flex-col leading-none">
          <span className="tb-label">next</span>
          <span className={`num mt-[3px] text-[11px] font-semibold ${building && timer <= 10 ? 'text-terra' : 'text-ink-soft'}`}>{building ? `${timer}s` : '--'}</span>
        </div>
        <div className="flex items-center gap-[2px]">
          {next.length ? next.map((q, i) => <ShapeIcon key={i} s={q.s} m={q.m} size={i === 0 ? 30 : 24} dim={i > 0} />) : <span className="tb-label px-1">last</span>}
        </div>
      </div>
      <div className="flex-1" />
      <button type="button" className="btn !px-0" disabled={!building} onClick={() => onRotate(-1)} aria-label="Rotate -15 degrees">
        <RotateCcw size={19} strokeWidth={SW} />
      </button>
      <button type="button" className="btn !px-0" disabled={!building} onClick={() => onRotate(1)} aria-label="Rotate +15 degrees">
        <RotateCw size={19} strokeWidth={SW} />
      </button>
      <button type="button" className="btn btn-terra !px-3" disabled={!view.canDrop} onClick={onDrop}>
        Drop
      </button>
      <button type="button" className="btn btn-brass !px-3" disabled={!view.canLock} onClick={onLock}>
        Lock in
      </button>
    </footer>
  );
};
