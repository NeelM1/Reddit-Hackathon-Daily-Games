import './index.css';

import { context, requestExpandedMode } from '@devvit/web/client';
import { StrictMode, useEffect, useState } from 'react';
import { createRoot } from 'react-dom/client';
import type { PostInfo } from '../shared/types';
import { ConceptCard } from './components/ConceptCard';
import { trpc } from './trpc';

const MiniDial = () => (
  <svg viewBox="0 0 200 110" className="w-44" aria-hidden="true">
    <line
      x1="0"
      y1="100"
      x2="26"
      y2="100"
      stroke="#7cc7b4"
      strokeWidth="8"
      strokeLinecap="round"
    />
    <path d="M 6 100 A 94 94 0 0 1 194 100 Z" fill="#252a52" />
    <path d="M 16 100 A 84 84 0 0 1 184 100 Z" fill="#3a4378" />
    <line
      x1="100"
      y1="100"
      x2="146"
      y2="35"
      stroke="#e8503a"
      strokeWidth="6"
      strokeLinecap="round"
    />
    <circle cx="100" cy="100" r="12" fill="#e8503a" />
  </svg>
);

const headline = (info: PostInfo | null) => {
  if (info?.kind === 'round') {
    return {
      title: `“${info.clue}”`,
      body: `u/${info.author} hid a target. ${info.guessCount} ${info.guessCount === 1 ? 'listener has' : 'listeners have'} tried to find it.`,
    };
  }
  if (info?.kind === 'daily') {
    return {
      title: `Daily Frequency #${info.number}`,
      body: 'Five signals, one shot each. Post your colour grid when you’re done.',
    };
  }
  return {
    title: 'Common Frequency',
    body: 'A psychic hides a target on a spectrum and gives one clue. Can you find it?',
  };
};

export const Splash = () => {
  const [info, setInfo] = useState<PostInfo | null>(null);

  useEffect(() => {
    let active = true;
    const load = () => {
      trpc.post.info
        .query()
        .then((next) => {
          if (active) setInfo(next);
        })
        .catch(() => {
          if (active) setInfo({ kind: 'hub' });
        });
    };
    const id = setTimeout(load, 0);
    return () => {
      active = false;
      clearTimeout(id);
    };
  }, []);

  const copy = headline(info);

  return (
    <div className="starfield flex min-h-screen flex-col items-center justify-center gap-4 px-6 text-center">
      <MiniDial />
      {info?.kind === 'round' && (
        <div className="w-full max-w-xs">
          <ConceptCard left={info.conceptLeft} right={info.conceptRight} />
        </div>
      )}
      <div className="flex flex-col gap-1">
        <h1 className="text-cream text-3xl leading-tight font-black">
          {copy.title}
        </h1>
        <p className="text-cream-dim text-base">
          {copy.body}
          {context.username ? ` You’re up, ${context.username}.` : ''}
        </p>
      </div>
      <button
        className="press bg-flame text-cream hover:bg-flame-dark min-h-12 cursor-pointer rounded-md px-8 py-3 text-lg font-black shadow-[0_4px_0_rgba(0,0,0,0.35)]"
        onClick={(e) => requestExpandedMode(e.nativeEvent, 'game')}
      >
        Tune in
      </button>
    </div>
  );
};

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <Splash />
  </StrictMode>
);
