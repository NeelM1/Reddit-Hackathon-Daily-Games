import { StrictMode, useEffect, useRef, useState, type MouseEvent } from 'react';
import { createRoot } from 'react-dom/client';
import { requestExpandedMode } from '@devvit/web/client';
import './index.css';
import type { DayResponse } from '../shared/api';
import { BLUEPRINTS } from '../shared/blueprints';
import { api, setHandoff } from './lib/api';
import { StartCard } from './ui/Cards';
import { StaticScene } from './ui/StaticScene';

/** Feed card: today's foundation drawn live with the #1 silhouette, and one Play button. */
const Splash = () => {
  const [data, setData] = useState<DayResponse | null>(null);
  const [failed, setFailed] = useState(false);
  const [inset, setInset] = useState(0);
  const cardRef = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const el = cardRef.current;
    if (!el) return;
    const ro = new ResizeObserver(() => setInset(el.getBoundingClientRect().height + 12));
    ro.observe(el);
    return () => ro.disconnect();
  }, [data]);
  useEffect(() => {
    api
      .day()
      .then(setData)
      .catch(() => setFailed(true));
  }, []);

  const open = (e: MouseEvent<HTMLButtonElement>, archive = false) => {
    setHandoff(archive ? { archive: true } : { play: true });
    try {
      requestExpandedMode(e.nativeEvent, 'game');
    } catch {
      location.href = archive ? 'game.html' : 'game.html?play';
    }
  };

  const bp = data ? BLUEPRINTS[data.bp]! : null;
  return (
    <div className="relative h-screen w-screen overflow-hidden">
      {bp && data && <StaticScene bp={bp} record={data.record.blocks} mine={data.me.blocks} inset={inset} />}
      <div className="absolute inset-0 flex items-end justify-center p-3">
        {bp && data ? (
          <div ref={cardRef} className="flex w-full justify-center">
          <StartCard
            bp={bp}
            day={data.day}
            date={data.date}
            record={data.record}
            best={data.me.best}
            compact
            onPlay={(e) => open(e)}
            onArchive={(e) => open(e, true)}
          />
          </div>
        ) : (
          <span className="num text-[12px] text-ink-faint">{failed ? "Couldn't load today's drawing." : 'unrolling today’s drawing…'}</span>
        )}
      </div>
    </div>
  );
};

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <Splash />
  </StrictMode>,
);
