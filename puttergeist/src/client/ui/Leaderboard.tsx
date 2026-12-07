import { formatClock } from '../../shared/date';
import type { DayStats, LeaderRow } from '../../shared/api';
import { Close } from './icons';

type Props = {
  title: string;
  top: LeaderRow[];
  rivals: LeaderRow[];
  total: number;
  stats: DayStats | null;
  par: number;
  meId: string | null;
  onClose: () => void;
};

const rel = (strokes: number, par: number) => {
  const d = strokes - par;
  return d === 0 ? 'E' : d > 0 ? `+${d}` : `${d}`;
};

export const Leaderboard = ({ title, top, rivals, total, stats, par, meId, onClose }: Props) => {
  const rows = [...top];
  for (const r of rivals) if (!rows.some((x) => x.userId === r.userId)) rows.push(r);
  return (
    <div className="veil" style={{ placeItems: 'center' }} onPointerDown={(e) => e.target === e.currentTarget && onClose()}>
      <div className="sheet" role="dialog" aria-label={`${title} leaderboard`}>
        <div className="sheet-head">
          <div>
            <div className="eyebrow">{title}</div>
            <h2>Leaderboard</h2>
          </div>
          <button className="x" onClick={onClose} aria-label="Close">
            <Close />
          </button>
        </div>
        <div className="sheet-list">
          {rows.length === 0 && <div className="sheet-empty">Nobody has holed out yet. Sink one and the top spot is yours.</div>}
          {rows.map((r, i) => (
            <div key={r.userId} className={`row num${r.userId === meId ? ' me' : ''}`} style={i === top.length && i > 0 ? { marginTop: 10 } : undefined}>
              <span className={`rank${r.rank <= 3 ? ' podium' : ''}`}>#{r.rank}</span>
              <span className="name">{r.username}</span>
              <span className="strokes">
                {r.strokes} <small style={{ color: 'var(--ink-soft)' }}>({rel(r.strokes, par)})</small>
              </span>
              <span className="time">{formatClock(r.timeMs)}</span>
            </div>
          ))}
        </div>
        {stats && (
          <div className="sheet-stats num">
            <div>
              <b>{total}</b>golfers
            </div>
            <div>
              <b>{stats.average ? stats.average.toFixed(1) : '–'}</b>avg strokes
            </div>
            <div>
              <b>{stats.aces}</b>aces
            </div>
            <div>
              <b>{stats.splashes}</b>splashes
            </div>
          </div>
        )}
      </div>
    </div>
  );
};
