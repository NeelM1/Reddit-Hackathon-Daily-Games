import { Check, RotateCcw, Volume2, VolumeX } from 'lucide-react';
import type { Guest, Venue } from '../../shared/puzzle';
import type { GuestStatus } from '../../shared/rules';
import { GuestFace } from './GuestToken';

export function Hud({
  code,
  title,
  swaps,
  par,
  happy,
  total,
  muted,
  onMute,
  onReset,
  canReset,
}: {
  code: string;
  title: string;
  swaps: number;
  par: number;
  happy: number;
  total: number;
  muted: boolean;
  onMute: () => void;
  onReset: () => void;
  canReset: boolean;
}) {
  return (
    <header className="sc-hud">
      <button type="button" className="sc-round" onClick={onMute} aria-label={muted ? 'Unmute' : 'Mute'}>
        {muted ? <VolumeX size={18} strokeWidth={2.25} /> : <Volume2 size={18} strokeWidth={2.25} />}
      </button>
      <div className="sc-hud-mid">
        <div className="sc-hud-title" title={`${code} ${title}`}>
          <b>{code}</b> {title}
        </div>
        <div className="sc-progress" aria-label={`${happy} of ${total} passengers happy`}>
          <div className="sc-progress-fill" style={{ transform: `scaleX(${happy / total})` }} />
          <span>
            {happy}/{total} happy
          </span>
        </div>
      </div>
      <div className={`sc-swaps${swaps > par ? ' is-over' : ''}`} aria-label={`${swaps} swaps, par ${par}`}>
        <b>{swaps}</b>
        <small>par {par}</small>
      </div>
      <button type="button" className="sc-round" onClick={onReset} aria-label="Reset seats" disabled={!canReset}>
        <RotateCcw size={18} strokeWidth={2.25} />
      </button>
    </header>
  );
}

export function RiderCard({
  venue,
  statuses,
  focus,
  hint,
  onSelect,
}: {
  venue: Venue;
  statuses: GuestStatus[];
  focus: Guest | null;
  hint: string | null;
  onSelect: (g: number) => void;
}) {
  if (focus) {
    const st = statuses[focus.id];
    return (
      <footer className="sc-card" aria-live="polite">
        <div className={`sc-card-portrait${st?.ok ? ' is-ok' : ''}`}>
          <GuestFace guest={focus} mood={st?.mood ?? 'calm'} size={48} />
        </div>
        <div className="sc-card-body">
          <div className="sc-card-name">
            {focus.name}
            <span className={`sc-card-tag${st?.ok ? ' is-ok' : ''}`}>{st?.ok ? 'Happy' : 'Not happy'}</span>
          </div>
          <ul className="sc-traits">
            {focus.lines.map((line, i) => (
              <li key={i} className={st?.ruleOk[i] ? 'is-ok' : ''}>
                <i className="sc-check">{st?.ruleOk[i] && <Check size={11} strokeWidth={3.5} />}</i>
                <span>{line}</span>
              </li>
            ))}
          </ul>
        </div>
      </footer>
    );
  }
  const unhappy = venue.guests.filter((g) => !statuses[g.id]?.ok);
  return (
    <footer className="sc-card is-list" aria-live="polite">
      {hint ? (
        <p className="sc-hint">{hint}</p>
      ) : unhappy.length === 0 ? (
        <p className="sc-hint">Everyone is happy.</p>
      ) : (
        <>
          <span className="sc-list-label">Unhappy</span>
          <div className="sc-chips">
            {unhappy.map((g) => (
              <button key={g.id} type="button" className="sc-chip" onClick={() => onSelect(g.id)}>
                <GuestFace guest={g} mood={statuses[g.id]?.mood ?? 'calm'} size={28} />
                <span>{g.short}</span>
              </button>
            ))}
          </div>
        </>
      )}
    </footer>
  );
}
