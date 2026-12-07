import { useEffect, useState, type ReactNode } from 'react';
import { formatClock, formatDay, msUntilRollover, type DayKey } from '../../shared/date';
import type { Course } from '../../shared/course';
import type { RoundFinishResponse, StreakInfo } from '../../shared/api';
import { scoreTerm } from '../../shared/sim/physics';

export type RoundSummary = {
  strokes: number;
  ms: number;
  sunk: boolean;
  /** per stroke: 'in' (dropped), 'wet' (splash) or 'ok' */
  marks: Array<'in' | 'wet' | 'ok'>;
};

/** daily: the hole of the day · hole: a player-built post · practice: warm-up · test: the builder's test putt */
export type CardMode = 'daily' | 'hole' | 'practice' | 'test';

export type PublishState = {
  subreddit: string | null;
  canPost: boolean;
  /** why posting is unavailable (logged out, out of posts) */
  blocked: string | null;
  busy: boolean;
  message: string | null;
  onPost: () => void;
  onEdit: () => void;
};

type Props = {
  mode: CardMode;
  course: Course;
  day: DayKey;
  author: string | null;
  summary: RoundSummary;
  server: Extract<RoundFinishResponse, { accepted: true }> | null;
  pending: boolean;
  error: string | null;
  streak: StreakInfo | null;
  shared: boolean;
  loggedIn: boolean;
  locked: boolean;
  onAgain: () => void;
  onShare: () => void;
  onBoard: () => void;
  onPractice: (() => void) | null;
  onToday: (() => void) | null;
  onBuild: (() => void) | null;
  publish: PublishState | null;
  shareMsg: string | null;
};

const useCountdown = () => {
  const [ms, setMs] = useState(msUntilRollover);
  useEffect(() => {
    const id = window.setInterval(() => setMs(msUntilRollover()), 30_000);
    return () => window.clearInterval(id);
  }, []);
  return `${Math.floor(ms / 3_600_000)}h ${String(Math.floor((ms % 3_600_000) / 60_000)).padStart(2, '0')}m`;
};

export const Scorecard = (p: Props) => {
  const countdown = useCountdown();
  const { course, summary, server, mode, publish } = p;
  const offline = mode === 'practice' || mode === 'test';
  const diff = summary.strokes - course.par;
  const term = summary.sunk ? scoreTerm(summary.strokes, course.par) : 'Picked up';
  const stampClass = !summary.sunk ? 'dnf' : diff > 0 ? 'over' : '';
  const relText = !summary.sunk ? 'max' : diff === 0 ? 'even' : diff > 0 ? `+${diff}` : `${diff}`;

  let note: ReactNode = null;
  if (mode === 'test') {
    if (publish?.message) note = publish.message;
    else if (!summary.sunk) note = 'Hole it out once to prove it can be done, then you can post it.';
    else if (publish?.blocked) note = publish.blocked;
    else
      note = (
        <>
          It drops! Posting puts this hole on <b>{publish?.subreddit ? `r/${publish.subreddit}` : 'the subreddit'}</b> under your name, with this round as the score to beat.
        </>
      );
  } else if (mode === 'practice') note = summary.sunk ? 'Nice. Today’s hole is waiting, and its ghosts are real players.' : 'Practice makes putts. Try it again?';
  else if (p.pending) note = 'Checking your card with the clubhouse…';
  else if (p.error) note = p.error;
  else if (server && !server.ranked && server.accepted) note = p.locked ? 'This hole’s board closed when the day ended. Just for fun now.' : 'Log in to get on the board.';
  else if (server?.isPB && server.previous) note = <>New best! Up from <b>{server.previous.strokes}</b> strokes · {formatClock(server.previous.timeMs)}</>;
  else if (server?.isPB) note = mode === 'hole' ? <>You're on u/{p.author}'s board.</> : <>Your first card today is on the board.</>;
  else if (server && summary.sunk) note = 'Not quite your best. Your best round still counts.';
  else if (server) note = 'Hole out to get on the board.';

  const eyebrow =
    mode === 'test' ? `Test putt · par ${course.par}` : mode === 'practice' ? 'Practice' : mode === 'hole' ? `Par ${course.par} · by u/${p.author ?? 'golfer'}` : `Hole of the day · par ${course.par}`;
  const corner = mode === 'test' ? 'Your hole' : mode === 'practice' ? 'Warm-up' : mode === 'hole' ? 'Player hole' : formatDay(p.day);

  return (
    <div className="veil">
      <div className="scorecard" role="dialog" aria-label="Round result">
        <div className="sc-head">
          <div style={{ minWidth: 0 }}>
            <div className="eyebrow">{eyebrow}</div>
            <div className="hole-name">{course.name}</div>
          </div>
          <div className="date">{corner}</div>
        </div>

        <div className="sc-main">
          <div className={`stamp ${stampClass}`}>
            <div>
              <b className="num">{summary.strokes}</b>
              <small>{relText}</small>
            </div>
          </div>
          <div style={{ minWidth: 0 }}>
            <div className="sc-term">{term}</div>
            <div className="sc-sub num">
              <b>{summary.strokes}</b> stroke{summary.strokes === 1 ? '' : 's'} in <b>{formatClock(summary.ms)}</b>
            </div>
            <div className="dots" aria-label="Strokes">
              {summary.marks.map((m, i) => (
                <span key={i} className={`dot${m === 'in' ? ' in' : m === 'wet' ? ' wet' : ''}`} />
              ))}
            </div>
          </div>
        </div>

        {!offline && (
          <div className="sc-rows num">
            <div>
              <div className="label">Rank</div>
              <div className="value">{server && server.rank > 0 ? `#${server.rank}` : '–'}</div>
            </div>
            <div>
              <div className="label">Golfers</div>
              <div className="value">{server ? server.total : '–'}</div>
            </div>
            {mode === 'hole' ? (
              <div>
                <div className="label">Par</div>
                <div className="value">{course.par}</div>
              </div>
            ) : (
              <div>
                <div className="label">Streak</div>
                <div className="value">{p.streak && p.streak.count > 0 ? `${p.streak.count}🔥` : '–'}</div>
              </div>
            )}
          </div>
        )}

        <div className="sc-note">{p.shareMsg ?? note}</div>

        <div className="sc-actions">
          {mode === 'test' && publish ? (
            summary.sunk ? (
              <>
                <button className="btn btn-turf" onClick={publish.onPost} disabled={!publish.canPost || publish.busy}>
                  {publish.busy ? 'Posting…' : 'Post my hole'}
                </button>
                <button className="btn btn-plain" onClick={publish.onEdit} disabled={publish.busy}>
                  Edit hole
                </button>
              </>
            ) : (
              <>
                <button className="btn btn-turf" onClick={p.onAgain}>
                  Try again
                </button>
                <button className="btn btn-plain" onClick={publish.onEdit}>
                  Edit hole
                </button>
              </>
            )
          ) : (
            <>
              <button className="btn btn-turf" onClick={p.onAgain}>
                Play again
              </button>
              {mode === 'practice' ? (
                p.onToday ? (
                  <button className="btn btn-plain" onClick={p.onToday}>
                    Today's hole
                  </button>
                ) : (
                  <span />
                )
              ) : (
                <button className="btn btn-plain" onClick={p.onShare} disabled={!p.loggedIn || p.shared || !server?.ranked || server.rank === 0}>
                  {p.shared ? 'Posted' : 'Post my card'}
                </button>
              )}
            </>
          )}
        </div>

        <div className="sc-foot">
          {mode === 'test' ? (
            summary.sunk ? (
              <button className="linkish" onClick={p.onAgain} disabled={publish?.busy}>
                Putt it again for a better first score
              </button>
            ) : (
              <span>Not posted yet</span>
            )
          ) : mode === 'practice' ? (
            <span>Unranked warm-up</span>
          ) : (
            <button className="linkish" onClick={p.onBoard}>
              Leaderboard
            </button>
          )}
          {mode === 'test' ? null : p.onToday && mode !== 'practice' ? (
            <button className="linkish" onClick={p.onToday}>
              Play today's hole
            </button>
          ) : p.onPractice ? (
            <button className="linkish" onClick={p.onPractice}>
              Warm up
            </button>
          ) : null}
          {mode === 'daily' && <span className="num">Next hole in {countdown}</span>}
        </div>

        {p.onBuild && mode !== 'test' && (
          <div className="sc-stub">
            <span>Got a hole in mind? Build it and post it here.</span>
            <button className="btn btn-plain" onClick={p.onBuild}>
              Build a hole
            </button>
          </div>
        )}
      </div>
    </div>
  );
};
