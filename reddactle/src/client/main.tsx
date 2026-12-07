import { useEffect, useRef, useState, type ReactNode } from 'react';
import { createRoot } from 'react-dom/client';
import { ArrowLeft, ArrowRight, BookOpen, CalendarDays, ChevronDown, Copy, Send, Target, Trophy, X } from 'lucide-react';
import { MAX_GUESSES, resultText, type ActionResult, type Probe, type PuzzleView } from '../shared/game';
import { Brand } from './brand';
import { Controls, type Notice } from './Controls';
import { Thread, type Highlight } from './Thread';
import './styles.css';

async function request<T>(path: string, options?: RequestInit): Promise<T> {
  const response = await fetch(path, options);
  const body: unknown = await response.json().catch(() => null);
  if (!response.ok) {
    const message = typeof body === 'object' && body && 'error' in body && typeof body.error === 'string'
      ? body.error : 'The game could not complete that request.';
    throw new Error(message);
  }
  if (body === null) throw new Error('The game server returned an unexpected response.');
  return body as T;
}

function errorMessage(error: unknown): string {
  return error instanceof Error ? error.message : 'Something went wrong. Try again.';
}

function Dialog({ children, close }: { children: ReactNode; close: () => void }) {
  const dialog = useRef<HTMLDialogElement>(null);
  useEffect(() => { dialog.current?.showModal(); }, []);
  return (
    <dialog ref={dialog} className="dialog" aria-labelledby="dialog-title" onCancel={close}
      onClick={event => { if (event.target === event.currentTarget) close(); }}>
      <div className="dialog-inner">
        <button className="icon-button close-dialog" onClick={close} aria-label="Close dialog"><X size={19} /></button>
        {children}
      </div>
    </dialog>
  );
}

function App() {
  const [selected, setSelected] = useState<string>('today');
  const [puzzle, setPuzzle] = useState<PuzzleView | null>(null);
  const [loadError, setLoadError] = useState('');
  const [retry, setRetry] = useState(0);
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState<Notice | null>(null);
  const [active, setActive] = useState<Highlight | null>(null);
  const [drawer, setDrawer] = useState(false);
  const [summaryOpen, setSummaryOpen] = useState(false);
  const [posted, setPosted] = useState(false);
  const [shareNotice, setShareNotice] = useState('');
  const busyRef = useRef(false);

  useEffect(() => {
    const controller = new AbortController();
    request<PuzzleView>(`/api/puzzle/${selected}`, { signal: controller.signal })
      .then(view => {
        if (!controller.signal.aborted) setPuzzle(view);
      })
      .catch(error => { if (!controller.signal.aborted) setLoadError(errorMessage(error)); });
    return () => controller.abort();
  }, [selected, retry]);

  useEffect(() => {
    if (!active) return;
    const element = document.getElementById(`word-${active.probe.tokenIds[active.index]}`);
    element?.scrollIntoView({ block: 'center', behavior: 'instant' });
  }, [active]);

  function select(id: number) {
    if (String(id) === selected || (selected === 'today' && id === puzzle?.id) || busyRef.current) return;
    setLoadError('');
    setNotice(null);
    setActive(null);
    setDrawer(false);
    setSummaryOpen(false);
    setPosted(false);
    setShareNotice('');
    setSelected(String(id));
  }

  function highlight(probe: Probe) {
    setActive(current => ({
      probe,
      index: current?.probe.word === probe.word ? (current.index + 1) % probe.hits : 0,
    }));
    setDrawer(false);
    if (drawer) requestAnimationFrame(() => document.getElementById('occurrence-next')?.focus({ preventScroll: true }));
  }

  function cycle(direction: number) {
    setActive(current => current && {
      ...current, index: (current.index + direction + current.probe.hits) % current.probe.hits,
    });
  }

  async function action(name: string, value?: string) {
    if (!puzzle || busyRef.current) return false;
    busyRef.current = true;
    setBusy(true);
    setNotice(null);
    try {
      const result = await request<ActionResult>(`/api/puzzle/${puzzle.id}/${name}`, {
        method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ value }),
      });
      setPuzzle(result.puzzle);
      if (result.probe) {
        const { word, hits, duplicate } = result.probe;
        const count = `${hits} ${hits === 1 ? 'match' : 'matches'}`;
        setNotice({ text: duplicate ? `“${word}” was already probed · ${count}.` : `“${word}” · ${count}.` });
      }
      if (name === 'hint') {
        setNotice({ text: 'Hint revealed.' });
        const clue = value === 'comment_sentence' ? 'top-comment' : value === 'members' ? 'member-clue' : 'post-flair';
        setDrawer(false);
        requestAnimationFrame(() => {
          const element = document.getElementById(clue);
          element?.scrollIntoView({ block: 'nearest' });
          element?.focus({ preventScroll: true });
        });
      }
      if (result.puzzle.progress.status !== 'playing') {
        setActive(null);
        setDrawer(false);
        setSummaryOpen(true);
      }
      return true;
    } catch (error) {
      const message = errorMessage(error);
      setNotice({ text: message, error: true });
      if (message === 'This puzzle has ended.') setRetry(index => index + 1);
      return false;
    } finally {
      setBusy(false);
      busyRef.current = false;
    }
  }

  async function share() {
    if (!puzzle?.canShare || busyRef.current || posted) return;
    busyRef.current = true;
    setBusy(true);
    setShareNotice('');
    try {
      await request<{ commentId: string }>(`/api/puzzle/${puzzle.id}/share`, { method: 'POST' });
      setPosted(true);
      setShareNotice('Result posted to the thread.');
    } catch (error) {
      setShareNotice(errorMessage(error));
    } finally {
      setBusy(false);
      busyRef.current = false;
    }
  }

  const progress = puzzle?.progress;
  const activeId = selected === 'today' ? puzzle?.id : Number(selected);
  const showingPuzzle = puzzle && puzzle.id === activeId;
  const previous = puzzle?.archive.filter(id => id < (activeId ?? 0)).at(-1);
  const next = puzzle?.archive.find(id => id > (activeId ?? 0));

  async function copy() {
    if (!puzzle || !progress) return;
    try {
      await navigator.clipboard.writeText(resultText(puzzle.id, progress));
      setShareNotice('Result copied.');
    } catch {
      setShareNotice('Clipboard access is unavailable.');
    }
  }

  return (
    <div className="app">
      <header className="topbar">
        <div className="topbar-inner">
          <Brand />
          <div className="archive-control" aria-label="Puzzle archive">
            <button className="icon-button" aria-label="Previous puzzle" disabled={previous === undefined || busy}
              onClick={() => previous !== undefined && select(previous)}><ArrowLeft size={15} /></button>
            <div className="puzzle-select">
              <CalendarDays size={14} aria-hidden="true" />
              <select aria-label="Select puzzle" value={activeId ?? ''} disabled={!puzzle || busy}
                onChange={event => select(Number(event.target.value))}>
                {!puzzle && <option value="">Puzzle</option>}
                {puzzle && [...new Set([...puzzle.archive, puzzle.id])].sort((a, b) => a - b).map(id => (
                  <option key={id} value={id}>#{id}{id === puzzle.dailyId ? ' · Today' : ''}</option>
                ))}
              </select>
              <ChevronDown size={13} aria-hidden="true" />
            </div>
            <button className="icon-button" aria-label="Next puzzle" disabled={next === undefined || busy}
              onClick={() => next !== undefined && select(next)}><ArrowRight size={15} /></button>
          </div>
          <dl className="stats">
            <div><dt>Probes</dt><dd>{progress?.probes.length ?? '–'}</dd></div>
            <div><dt><span className="desktop-only">Sub </span>Guesses</dt><dd>{progress ? `${progress.guesses.length}/${MAX_GUESSES}` : '–'}</dd></div>
          </dl>
        </div>
      </header>

      {showingPuzzle ? (
        <main className="board">
          <Thread puzzle={puzzle} active={active} cycle={cycle} clear={() => setActive(null)} />
          <Controls key={puzzle.id} puzzle={puzzle} busy={busy} notice={notice} selectedWord={active?.probe.word}
            highlight={highlight} action={action} giveUp={() => void action('give-up')} showSummary={() => setSummaryOpen(true)}
            drawer={drawer} toggleDrawer={() => setDrawer(!drawer)} />
        </main>
      ) : (
        <main className="loading" aria-live="polite">
          <BookOpen size={25} />
          {loadError ? <><p>{loadError}</p><button className="utility" onClick={() => { setLoadError(''); setRetry(retry + 1); }}>Retry</button></>
            : <p>Opening the puzzle…</p>}
        </main>
      )}

      {summaryOpen && puzzle && progress && (
        <Dialog close={() => setSummaryOpen(false)}>
            <span className={`dialog-icon ${progress.status === 'won' ? 'winner' : ''}`}>
              {progress.status === 'won' ? <Trophy size={23} /> : <Target size={23} />}
            </span>
            <h2 id="dialog-title">{progress.status === 'won' ? 'Subreddit found!' : progress.status === 'lost' ? 'Out of guesses' : 'Answer revealed'}</h2>
            <p className="summary-answer">r/{puzzle.subreddit.name}</p>
            <dl className="summary-stats">
              <div><dt>Probes</dt><dd>{progress.probes.length}</dd></div>
              <div><dt>Guesses</dt><dd>{progress.guesses.length}/{MAX_GUESSES}</dd></div>
              <div><dt>Hints</dt><dd>{progress.hints.length}</dd></div>
            </dl>
            {puzzle.canShare ? (
              <button className="primary post-result" onClick={() => void share()} disabled={busy || posted}>
                <Send size={16} /> {posted ? 'Result posted' : 'Post result to thread'}
              </button>
            ) : (
              <button className="primary post-result" onClick={() => void copy()}><Copy size={16} /> Copy result</button>
            )}
            {shareNotice && <p role="status" className="share-status">{shareNotice}</p>}
            <button className="text-button" onClick={() => setSummaryOpen(false)}>Read the thread</button>
        </Dialog>
      )}
    </div>
  );
}

createRoot(document.getElementById('root')!).render(<App />);
