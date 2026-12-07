import { useCallback, useEffect, useMemo, useRef, useState, type MouseEvent } from 'react';
import { canRunAsUser } from '@devvit/web/client';
import { badgeFor, type InitResponse } from '../shared/api';
import { statusAll } from '../shared/puzzle';
import { geometryOf } from '../shared/rules';
import { FLIGHTS, venueAt } from '../shared/venues';
import { Board } from './components/Board';
import { Archive, EndCard, StartCard, type EndInfo } from './components/Cards';
import { Hud, RiderCard } from './components/Chrome';
import * as sfx from './game/audio';
import { fetchInit, offlineInit, postShare, postSolve, postSubscribe } from './lib/api';

type Mode = 'loading' | 'start' | 'play' | 'celebrate' | 'end';
type Session = { kind: 'daily' | 'preview'; day: number | null; venueIndex: number };

const HINT_KEY = 'sc-hint-seen';
const readHintSeen = () => {
  try {
    return localStorage.getItem(HINT_KEY) === '1';
  } catch {
    return false;
  }
};

/** User actions need Reddit's per-app consent first; outside Reddit (local harness) there is nothing to ask. */
const askRunAsUser = async (e: MouseEvent): Promise<boolean> => {
  try {
    return await canRunAsUser(e.nativeEvent);
  } catch {
    return typeof (window as unknown as { devvit?: unknown }).devvit === 'undefined';
  }
};

export function App() {
  const [init, setInit] = useState<InitResponse | null>(null);
  const [online, setOnline] = useState(true);
  const [session, setSession] = useState<Session | null>(null);
  const [mode, setMode] = useState<Mode>('loading');
  const [guestAt, setGuestAt] = useState<number[]>([]);
  const [swaps, setSwaps] = useState(0);
  const [selected, setSelected] = useState<number | null>(null);
  const [hovered, setHovered] = useState<number | null>(null);
  const [muted, setMutedState] = useState(sfx.isMuted());
  const [hint, setHint] = useState<string | null>(null);
  const [archiveOpen, setArchiveOpen] = useState(false);
  const [end, setEnd] = useState<EndInfo | null>(null);
  const [flashes, setFlashes] = useState<number[]>([]);
  const flashTimer = useRef(0);
  const t0 = useRef(0);

  const venue = useMemo(() => (session ? venueAt(session.venueIndex) : null), [session]);
  const geo = useMemo(() => (venue ? geometryOf(venue.layout) : null), [venue]);
  const statuses = useMemo(() => (venue && geo && guestAt.length ? statusAll(venue, geo, guestAt) : []), [venue, geo, guestAt]);
  const happy = statuses.filter((s) => s.ok).length;

  const loadDay = useCallback(async (day?: number) => {
    setMode('loading');
    let data: InitResponse;
    try {
      data = await fetchInit(day);
      setOnline(true);
    } catch {
      data = offlineInit(day);
      setOnline(false);
    }
    const v = venueAt(data.venueIndex);
    setInit(data);
    setSession({ kind: 'daily', day: data.day, venueIndex: data.venueIndex });
    setGuestAt([...v.start]);
    setSwaps(0);
    setSelected(null);
    setEnd(null);
    setMode('start');
  }, []);

  useEffect(() => {
    void loadDay().then(() => {
      const q = Number(new URLSearchParams(window.location.search).get('preview'));
      if (Number.isInteger(q) && q >= 1 && q <= FLIGHTS.length) openPreview(q - 1);
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [loadDay]);

  const openPreview = (venueIndex: number) => {
    const v = venueAt(venueIndex);
    setSession({ kind: 'preview', day: null, venueIndex });
    setGuestAt([...v.start]);
    setSwaps(0);
    setSelected(null);
    setEnd(null);
    setArchiveOpen(false);
    setMode('start');
  };

  const play = () => {
    if (!venue) return;
    sfx.unlockAudio();
    sfx.clack(1.1);
    setGuestAt([...venue.start]);
    setSwaps(0);
    setSelected(null);
    setEnd(null);
    t0.current = performance.now();
    if (!readHintSeen()) setHint('Tap a passenger to read their needs. Tap another to swap seats, or drag.');
    setMode('play');
  };

  const isReplay = session?.kind === 'daily' && init?.record != null;

  const finish = useCallback(
    async (final: number[], totalSwaps: number) => {
      if (!venue || !session || !init) return;
      const ms = performance.now() - t0.current;
      const practice = session.kind === 'preview' || init.record != null;
      const base: EndInfo = {
        swaps: totalSwaps,
        ms,
        badge: badgeFor(totalSwaps, venue.par),
        par: venue.par,
        optimal: venue.optimal,
        practice,
        saved: null,
        savedRecord: init.record,
        percentile: init.percentile,
        streak: init.username ? init.streak : null,
        loggedIn: init.username !== null,
        error: null,
      };
      if (practice || !init.username || !online || session.day === null) {
        setEnd(base);
        return;
      }
      try {
        const res = await postSolve({ day: session.day, final, swaps: totalSwaps, ms: Math.round(ms) });
        setEnd({ ...base, saved: res, savedRecord: res.record, percentile: res.percentile, streak: res.streak });
        setInit((cur) =>
          cur
            ? {
                ...cur,
                record: res.record,
                percentile: res.percentile,
                solves: res.solves,
                streak: res.streak,
                archive: cur.archive.map((a) => (a.day === session.day ? { ...a, solved: res.record.result } : a)),
              }
            : cur,
        );
      } catch (e) {
        setEnd({ ...base, error: e instanceof Error ? e.message : 'Could not save your result.' });
      }
    },
    [venue, session, init, online],
  );

  const onSwap = (a: number, b: number) => {
    if (!venue || !geo || mode !== 'play' || a === b) return;
    const next = [...guestAt];
    [next[a], next[b]] = [next[b]!, next[a]!];
    const before = statuses;
    const after = statusAll(venue, geo, next);
    const n = swaps + 1;
    setGuestAt(next);
    setSwaps(n);
    if (hint) {
      setHint(null);
      try {
        localStorage.setItem(HINT_KEY, '1');
      } catch {
        /* storage blocked */
      }
    }
    sfx.swapClack();
    const soured = after.map((st, i) => (!st.ok && before[i]?.ok ? i : -1)).filter((i) => i >= 0);
    const moved = [next[a]!, next[b]!].filter((gi) => !after[gi]!.ok);
    setFlashes([...new Set([...soured, ...moved])]);
    window.clearTimeout(flashTimer.current);
    flashTimer.current = window.setTimeout(() => setFlashes([]), 1700);
    const gained = after.filter((s, i) => s.ok && !before[i]?.ok).length;
    const lost = after.filter((s, i) => !s.ok && before[i]?.ok).length;
    const okCount = after.filter((s) => s.ok).length;
    if (okCount === after.length) {
      setMode('celebrate');
      setSelected(null);
      window.setTimeout(() => sfx.celebrate(), 140);
      void finish(next, n);
      window.setTimeout(() => setMode('end'), 1500);
      return;
    }
    if (gained > 0) window.setTimeout(() => sfx.marimba(Math.min(10, okCount)), 120);
    if (lost > 0) window.setTimeout(() => sfx.thrum(), gained > 0 ? 260 : 110);
  };

  const reset = () => {
    if (!venue) return;
    sfx.clack(0.8);
    setGuestAt([...venue.start]);
    setSwaps(0);
    setSelected(null);
  };

  const toggleMute = () => {
    const m = !muted;
    sfx.setMuted(m);
    setMutedState(m);
    if (!m) {
      sfx.unlockAudio();
      sfx.tick();
    }
  };

  const select = (g: number | null) => {
    if (g !== null && g !== selected) sfx.tick();
    setSelected(g);
  };

  if (!venue || !geo || !session || !init) {
    return (
      <div className="sc-root">
        <div className="sc-loading">Setting the tables…</div>
      </div>
    );
  }

  const kicker = session.kind === 'preview' ? `Preview · ${venue.code}` : `Day ${session.day} · ${venue.code}`;
  const focusId = selected ?? (mode === 'play' ? hovered : null);
  const focus = focusId !== null ? venue.guests[focusId]! : null;

  return (
    <div className="sc-root">
      <Hud
        code={venue.code}
        title={venue.title}
        swaps={swaps}
        par={venue.par}
        happy={happy}
        total={venue.guests.length}
        muted={muted}
        onMute={toggleMute}
        onReset={reset}
        canReset={mode === 'play' && swaps > 0}
      />
      <main className={`sc-stage${mode === 'start' || mode === 'loading' ? ' is-dim' : ''}`}>
        <Board
          venue={venue}
          geo={geo}
          guestAt={guestAt}
          statuses={statuses}
          selected={selected}
          interactive={mode === 'play'}
          celebrating={mode === 'celebrate' || mode === 'end'}
          onSelect={select}
          onSwap={onSwap}
          flashes={flashes}
          onPick={sfx.pickUp}
          onHover={setHovered}
        />
      </main>
      <RiderCard venue={venue} statuses={statuses} focus={mode === 'play' ? focus : null} hint={mode === 'play' ? hint : 'Every passenger is picky. Make all of them happy at once.'} onSelect={select} />

      {mode === 'start' && (
        <StartCard
          dayLabel={kicker}
          title={venue.title}
          guests={venue.guests.length}
          par={venue.par}
          solves={session.kind === 'daily' && online ? init.solves : null}
          streak={init.streak.current}
          solved={isReplay}
          practice={session.kind === 'preview'}
          onPlay={play}
          onResult={() => {
            setEnd({
              swaps: init.record!.swaps,
              ms: init.record!.ms,
              badge: init.record!.result,
              par: venue.par,
              optimal: venue.optimal,
              practice: false,
              saved: null,
              savedRecord: init.record,
              percentile: init.percentile,
              streak: init.streak,
              loggedIn: init.username !== null,
              error: null,
            });
            setMode('end');
          }}
          onArchive={() => setArchiveOpen(true)}
        />
      )}
      {mode === 'end' && end && (
        <EndCard
          info={end}
          dayLabel={kicker}
          title={venue.title}
          subscribed={init.subscribed}
          subName={init.subreddit}
          onShare={async (e) => {
            if (!(await askRunAsUser(e))) return 'Reddit needs your OK to comment for you.';
            try {
              return (await postShare(session.day ?? init.day)).message;
            } catch (e) {
              return e instanceof Error ? e.message : 'Could not post.';
            }
          }}
          onSubscribe={async (e) => {
            if (!(await askRunAsUser(e))) return false;
            try {
              await postSubscribe();
              setInit((c) => (c ? { ...c, subscribed: true } : c));
              return true;
            } catch {
              return false;
            }
          }}
          onArchive={() => setArchiveOpen(true)}
          onReplay={play}
        />
      )}
      {archiveOpen && (
        <Archive
          entries={init.archive}
          today={init.today}
          onClose={() => setArchiveOpen(false)}
          onPickDay={(d) => {
            setArchiveOpen(false);
            void loadDay(d);
          }}
          onPickPreview={openPreview}
        />
      )}
    </div>
  );
}
