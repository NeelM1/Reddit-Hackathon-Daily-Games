import { useState, type MouseEvent } from 'react';
import { BADGE_LABEL, fmtTime, type ArchiveEntry, type ResultBadge, type SolveResponse, type Streak } from '../../shared/api';
import { prettyDate } from '../../shared/dates';
import { FLIGHTS } from '../../shared/venues';

const Divider = () => (
  <svg className="sc-fleuron" viewBox="0 0 120 12" aria-hidden="true">
    <line x1="0" y1="6" x2="44" y2="6" stroke="currentColor" strokeWidth="1.5" strokeDasharray="3 4" strokeLinecap="round" />
    <path d="M50 6 L70 6 M63 1.5 L71 6 L63 10.5 M56 3 L58 6 L56 9" stroke="currentColor" strokeWidth="2" fill="none" strokeLinecap="round" strokeLinejoin="round" />
    <line x1="76" y1="6" x2="120" y2="6" stroke="currentColor" strokeWidth="1.5" strokeDasharray="3 4" strokeLinecap="round" />
  </svg>
);

export function StartCard({
  dayLabel,
  title,
  guests,
  par,
  solves,
  streak,
  solved,
  practice,
  onPlay,
  onResult,
  onArchive,
}: {
  dayLabel: string;
  title: string;
  guests: number;
  par: number;
  solves: number | null;
  streak: number;
  solved: boolean;
  practice: boolean;
  onPlay: () => void;
  onResult: () => void;
  onArchive: () => void;
}) {
  return (
    <div className="sc-overlay">
      <section className="sc-invite" aria-label="Start">
        <p className="sc-invite-kicker">{dayLabel}</p>
        <h1 className="sc-logo">Seating Chart</h1>
        <p className="sc-invite-venue">{title}</p>
        <Divider />
        <p className="sc-invite-hook">Seat {guests} picky passengers.</p>
        <dl className="sc-invite-facts">
          <div>
            <dt>Par</dt>
            <dd>{par} swaps</dd>
          </div>
          {solves !== null && (
            <div>
              <dt>Seated today</dt>
              <dd>{solves.toLocaleString()}</dd>
            </div>
          )}
          {streak > 0 && (
            <div>
              <dt>Your streak</dt>
              <dd>{streak} {streak === 1 ? 'day' : 'days'}</dd>
            </div>
          )}
        </dl>
        {solved ? (
          <>
            <button type="button" className="sc-btn is-primary" onClick={onResult}>
              See your result
            </button>
            <button type="button" className="sc-link" onClick={onPlay}>
              Replay for fun
            </button>
          </>
        ) : (
          <button type="button" className="sc-btn is-primary is-big" onClick={onPlay}>
            {practice ? 'Play preview' : 'Play'}
          </button>
        )}
        <button type="button" className="sc-link" onClick={onArchive}>
          Archive
        </button>
      </section>
    </div>
  );
}

export interface EndInfo {
  swaps: number;
  ms: number;
  badge: ResultBadge;
  par: number;
  optimal: number;
  practice: boolean;
  saved: SolveResponse | null;
  savedRecord: { swaps: number; ms: number; result: ResultBadge; shared: boolean } | null;
  percentile: number | null;
  streak: Streak | null;
  loggedIn: boolean;
  error: string | null;
}

export function EndCard({
  info,
  dayLabel,
  title,
  subscribed,
  subName,
  onShare,
  onSubscribe,
  onArchive,
  onReplay,
}: {
  info: EndInfo;
  dayLabel: string;
  title: string;
  subscribed: boolean;
  subName: string;
  onShare: (e: MouseEvent) => Promise<string>;
  onSubscribe: (e: MouseEvent) => Promise<boolean>;
  onArchive: () => void;
  onReplay: () => void;
}) {
  const [shareMsg, setShareMsg] = useState<string | null>(info.savedRecord?.shared ? 'Posted to the comments.' : null);
  const [busy, setBusy] = useState(false);
  const [subbed, setSubbed] = useState(subscribed);
  const [subError, setSubError] = useState<string | null>(null);
  const rec = info.savedRecord;
  const swaps = rec?.swaps ?? info.swaps;
  const ms = rec?.ms ?? info.ms;
  const badge = rec?.result ?? info.badge;
  const diff = swaps - info.par;

  return (
    <div className="sc-overlay is-end">
      <section className="sc-result" aria-label="Result">
        <p className="sc-invite-kicker">{dayLabel}</p>
        <p className="sc-result-venue">{title}</p>
        <div className={`sc-stamp is-${badge}`}>
          <span>{BADGE_LABEL[badge]}</span>
        </div>
        <dl className="sc-result-grid">
          <div>
            <dt>Swaps</dt>
            <dd>
              {swaps}
              <small> / par {info.par}</small>
            </dd>
          </div>
          <div>
            <dt>Time</dt>
            <dd>{fmtTime(ms)}</dd>
          </div>
          <div>
            <dt>Hosts beaten</dt>
            <dd>{info.percentile !== null ? `${info.percentile}%` : '—'}</dd>
          </div>
          <div>
            <dt>Streak</dt>
            <dd>{info.streak ? `${info.streak.current}d` : '—'}</dd>
          </div>
        </dl>
        <p className="sc-result-note">
          {info.practice && rec
            ? `Replay: ${info.swaps} swaps. Your saved result stands.`
            : info.practice
              ? `Preview round. The best possible was ${info.optimal} swaps.`
              : diff < 0
                ? `Under par. ${info.optimal} is the fewest possible.`
                : diff === 0
                  ? `Right on par. ${info.optimal} swaps is perfect.`
                  : `${diff} over par. ${info.optimal} swaps is perfect.`}
        </p>
        {info.saved?.flair && <p className="sc-flair">Flair set: {info.saved.flair}</p>}
        {info.error && <p className="sc-result-error">{info.error}</p>}
        <div className="sc-result-actions">
          {info.loggedIn && rec ? (
            <button
              type="button"
              className="sc-btn is-primary"
              disabled={busy || shareMsg !== null}
              onClick={async (e) => {
                setBusy(true);
                setShareMsg(await onShare(e));
                setBusy(false);
              }}
            >
              {shareMsg ?? 'Share to comments'}
            </button>
          ) : !info.loggedIn && !info.practice ? (
            <p className="sc-result-note">Log in to Reddit to save your result and streak.</p>
          ) : null}
          {info.loggedIn && !subbed && (
            <button
              type="button"
              className="sc-btn is-gold"
              disabled={busy}
              onClick={async (e) => {
                setBusy(true);
                setSubError(null);
                if (await onSubscribe(e)) setSubbed(true);
                else setSubError('Subscribing didn’t go through. Try again?');
                setBusy(false);
              }}
            >
              Subscribe to r/{subName}
            </button>
          )}
          {subError && <p className="sc-result-error">{subError}</p>}
          {subbed && <p className="sc-result-note is-ok">Subscribed. A new flight boards every day at 00:00 UTC.</p>}
        </div>
        <div className="sc-result-links">
          <button type="button" className="sc-link" onClick={onArchive}>
            Archive
          </button>
          <button type="button" className="sc-link" onClick={onReplay}>
            Replay
          </button>
        </div>
      </section>
    </div>
  );
}

export function Archive({
  entries,
  today,
  onPickDay,
  onPickPreview,
  onClose,
}: {
  entries: ArchiveEntry[];
  today: number;
  onPickDay: (day: number) => void;
  onPickPreview: (venueIndex: number) => void;
  onClose: () => void;
}) {
  const aired = new Set(entries.map((e) => e.venueIndex));
  const upcoming = FLIGHTS.map((v, i) => ({ i, title: v.title })).filter((v) => !aired.has(v.i));
  return (
    <div className="sc-overlay is-archive" onPointerDown={(e) => e.target === e.currentTarget && onClose()}>
      <section className="sc-drawer" aria-label="Archive">
        <header className="sc-drawer-head">
          <h2>Archive</h2>
          <button type="button" className="sc-link" onClick={onClose}>
            Close
          </button>
        </header>
        <div className="sc-drawer-body">
          <h3>Past days</h3>
          <ul>
            {entries.map((e) => (
              <li key={e.day}>
                <button type="button" onClick={() => onPickDay(e.day)}>
                  <span className="sc-arch-day">Day {e.day}</span>
                  <span className="sc-arch-title">{e.title}</span>
                  <span className={`sc-arch-state${e.solved ? ` is-${e.solved}` : ''}`}>
                    {e.solved ? BADGE_LABEL[e.solved] : e.day === today ? 'Today' : prettyDate(e.day)}
                  </span>
                </button>
              </li>
            ))}
          </ul>
          {upcoming.length > 0 && (
            <>
              <h3>Coming up (unranked preview)</h3>
              <ul>
                {upcoming.map((v) => (
                  <li key={v.i}>
                    <button type="button" onClick={() => onPickPreview(v.i)}>
                      <span className="sc-arch-day">No. {String(v.i + 1).padStart(2, '0')}</span>
                      <span className="sc-arch-title">{v.title}</span>
                      <span className="sc-arch-state">Preview</span>
                    </button>
                  </li>
                ))}
              </ul>
            </>
          )}
        </div>
      </section>
    </div>
  );
}
