import { useState, type FormEvent } from 'react';
import { ArrowDown, ArrowUp, Check, ChevronsUp, ChevronDown, Crosshair, Flag, Lightbulb, List, Search, X } from 'lucide-react';
import { HINTS, MAX_GUESSES, type HintId, type Probe, type PuzzleView } from '../shared/game';
import { GuessField } from './GuessField';

export type Notice = { text: string; error?: boolean };

export function Controls({
  puzzle, busy, highlight, selectedWord, notice, action, giveUp, showSummary, drawer, toggleDrawer,
}: {
  puzzle: PuzzleView;
  busy: boolean;
  highlight: (probe: Probe) => void;
  selectedWord?: string;
  notice: Notice | null;
  action: (action: 'probe' | 'guess-sub' | 'hint', value: string) => Promise<boolean>;
  giveUp: () => void;
  showSummary: () => void;
  drawer: boolean;
  toggleDrawer: () => void;
}) {
  const { progress } = puzzle;
  const ended = progress.status !== 'playing';
  const unavailable = busy || ended;
  const [hintsOpen, setHintsOpen] = useState(false);
  const [word, setWord] = useState('');
  const missed = progress.guesses.filter(guess => !guess.correct).reverse();
  const hints = HINTS.filter(hint => puzzle.availableHints.includes(hint.id));
  const remainingHints = hints.filter(hint => !progress.hints.includes(hint.id)).length;

  async function probe(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!word.trim() || unavailable) return;
    if (await action('probe', word)) setWord('');
  }

  function hint(id: HintId) {
    setHintsOpen(false);
    void action('hint', id);
  }

  return (
    <aside className={`controls ${drawer ? 'drawer-open' : ''}`} aria-label="Puzzle controls">
      <button className="drawer-toggle" onClick={toggleDrawer} aria-expanded={drawer} aria-controls="control-panel">
        <span><Crosshair size={17} aria-hidden="true" /> Puzzle controls</span>
        <span>{progress.guesses.length}/{MAX_GUESSES} guesses {drawer ? <ChevronDown size={16} /> : <ChevronsUp size={16} />}</span>
      </button>
      <div className="control-panel" id="control-panel">
        <div className="controls-top">
          <h2>Puzzle controls</h2>
          <div className="utility-row">
            {!ended && <>
              {hints.length > 0 && <div className="hint-wrap" onKeyDown={event => {
                if (event.key === 'Escape') {
                  setHintsOpen(false);
                  document.getElementById('hint-button')?.focus();
                }
              }}>
                <button id="hint-button" className="utility" onClick={() => setHintsOpen(!hintsOpen)}
                  disabled={unavailable || !remainingHints}
                  aria-expanded={hintsOpen} aria-controls="hint-options">
                  <Lightbulb size={16} /> Hints <span className="hint-count">{remainingHints}</span>
                  <ChevronDown size={13} />
                </button>
                <div id="hint-options" className="hint-menu" hidden={!hintsOpen}>
                  {hints.map(option => (
                    <button key={option.id} disabled={busy || progress.hints.includes(option.id)} onClick={() => hint(option.id)}>
                      <span>{option.label}</span>
                      {progress.hints.includes(option.id) && <Check size={15} aria-label="Used" />}
                    </button>
                  ))}
                </div>
              </div>}
              <button className="utility give-up" disabled={busy} onClick={giveUp}><Flag size={15} /> Give up</button>
            </>}
            {ended && <button className="utility" onClick={showSummary}>View result</button>}
          </div>
        </div>
        <div className="console-fields">
          <section className="control-section">
            <label className="field-label" htmlFor="probe-input"><Search size={16} /> Word probe</label>
            <p>Reveal every match in the thread.</p>
            <form onSubmit={probe} className="form-row">
              <input id="probe-input" value={word} onChange={event => setWord(event.target.value)}
                disabled={unavailable} maxLength={48} autoComplete="off" spellCheck={false} placeholder="Enter a word…" />
              <button className="primary" disabled={unavailable || !word.trim()}><Search size={16} /> Probe</button>
            </form>
          </section>
          <section className="control-section">
            <label className="field-label" htmlFor="subreddit-input"><Crosshair size={16} /> Subreddit guess</label>
            <p>Type any subreddit name. <span>{MAX_GUESSES - progress.guesses.length} guesses left.</span></p>
            <GuessField disabled={unavailable} guessed={progress.guesses.map(item => item.name)} submit={name => action('guess-sub', name)} />
            {missed.length > 0 && (
              <ul className="wrong-guesses" aria-label="Previous subreddit guesses">
                {missed.map(guess => (
                  <li key={guess.name}>
                    <strong><X size={14} /> r/{guess.name}</strong>
                    {(guess.targetCategory || guess.size) && <div>
                      {guess.targetCategory && <span title={guess.categoryMatch ? 'Category matches' : 'Target category'}>
                        {guess.categoryMatch ? <Check size={13} aria-label="Category matches" /> : <X size={13} aria-label="Target category" />} {guess.targetCategory}
                      </span>}
                      {guess.size && <span>{guess.size === 'larger' ? <ArrowUp size={13} /> : guess.size === 'smaller' ? <ArrowDown size={13} /> : null}
                        {guess.size === 'same' ? 'Same membership size' : `Target is ${guess.size}`}</span>}
                    </div>}
                  </li>
                ))}
              </ul>
            )}
          </section>
        </div>
        {notice && <p className={`notice ${notice.error ? 'notice-error' : ''}`} role={notice.error ? 'alert' : 'status'}>{notice.text}</p>}
        <section className="history" aria-labelledby="history-heading">
          <header>
            <h3 id="history-heading"><List size={16} /> Probe history</h3>
            <span>{progress.probes.length}</span>
          </header>
          <div className="history-table">
            <table>
              <thead><tr><th scope="col">#</th><th scope="col">Word</th><th scope="col">Hits</th></tr></thead>
              <tbody>
                {[...progress.probes].reverse().map((item, index) => (
                  <tr key={item.word} className={item.word === selectedWord ? 'active-row' : ''}>
                    <td>{progress.probes.length - index}</td>
                    <td>{item.hits ? (
                      <button onClick={() => highlight(item)} title="Highlight matches"
                        aria-pressed={item.word === selectedWord}>{item.word}</button>
                    ) : item.word}</td>
                    <td>{item.hits}</td>
                  </tr>
                ))}
              </tbody>
            </table>
            {!progress.probes.length && (
              <div className="empty-history">
                <span><Search size={19} /></span>
                <strong>No probes yet</strong>
              </div>
            )}
          </div>
        </section>
      </div>
    </aside>
  );
}

