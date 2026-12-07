import { useEffect, useState } from 'react';

type CountdownProps = {
  until: number;
};

const format = (ms: number) => {
  const total = Math.ceil(ms / 1000);
  const hours = Math.floor(total / 3600);
  const minutes = Math.floor((total % 3600) / 60);
  const seconds = total % 60;
  const mm = String(minutes).padStart(2, '0');
  const ss = String(seconds).padStart(2, '0');
  return hours > 0 ? `${hours}:${mm}:${ss}` : `${mm}:${ss}`;
};

export const Countdown = ({ until }: CountdownProps) => {
  const [now, setNow] = useState(() => Date.now());

  useEffect(() => {
    const id = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(id);
  }, []);

  const remaining = Math.max(0, until - now);
  return (
    <span className="font-mono tabular-nums">
      {remaining === 0 ? 'rotating…' : format(remaining)}
    </span>
  );
};
