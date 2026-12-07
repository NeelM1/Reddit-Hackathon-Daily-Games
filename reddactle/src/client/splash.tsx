import { requestExpandedMode } from '@devvit/web/client';
import { ArrowUpRight } from 'lucide-react';
import { useEffect, useState } from 'react';
import { createRoot } from 'react-dom/client';
import { Brand } from './brand';
import './styles.css';

function Splash() {
  const [length, setLength] = useState<number>();

  useEffect(() => {
    const controller = new AbortController();
    void fetch('/api/puzzle/preview', { signal: controller.signal })
      .then(async response => {
        if (!response.ok) return;
        const data = await response.json() as { subredditLength?: number };
        if (!controller.signal.aborted && typeof data.subredditLength === 'number') setLength(data.subredditLength);
      })
      .catch(() => {});
    return () => controller.abort();
  }, []);

  return (
    <main className="splash">
      <Brand />
      <div className="splash-clue" aria-hidden={length === undefined} aria-label={length === undefined ? undefined : `Hidden subreddit, ${length} characters`}>
        <span>r/</span><span className="redaction">{length ?? '\u00a0'}</span>
      </div>
      <h1>Guess the subreddit.</h1>
      <p>Uncover words in a redacted Reddit thread. You have five guesses to find where it belongs.</p>
      <button className="primary" onClick={event => requestExpandedMode(event.nativeEvent, 'game')}>
        Play Reddactle <ArrowUpRight size={17} />
      </button>
    </main>
  );
}

createRoot(document.getElementById('root')!).render(<Splash />);
