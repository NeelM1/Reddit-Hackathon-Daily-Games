const base = { fill: 'none', stroke: 'currentColor', strokeWidth: 2.4, strokeLinecap: 'round' as const, strokeLinejoin: 'round' as const, viewBox: '0 0 24 24', 'aria-hidden': true };

export const Trophy = () => (
  <svg viewBox="0 0 24 24" aria-hidden>
    <path d="M7 4h10v4a5 5 0 0 1-10 0z" fill="#fff" />
    <path d="M7 6H4.5a2.5 2.5 0 0 0 2.6 3.4M17 6h2.5a2.5 2.5 0 0 1-2.6 3.4" stroke="#fff" strokeWidth="1.8" fill="none" strokeLinecap="round" />
    <path d="M10.5 13h3l.5 4h-4z M8 18h8v2.5H8z" fill="#fff" />
  </svg>
);

export const Plus = () => (
  <svg {...base}>
    <path d="M12 5v14M5 12h14" />
  </svg>
);

export const Minus = () => (
  <svg {...base}>
    <path d="M5 12h14" />
  </svg>
);

export const Expand = () => (
  <svg {...base} strokeWidth={2}>
    <path d="M4 9V4h5M20 9V4h-5M4 15v5h5M20 15v5h-5" />
  </svg>
);

export const GhostIcon = ({ off }: { off: boolean }) => (
  <svg {...base} strokeWidth={2}>
    <path d="M6 20V11a6 6 0 0 1 12 0v9l-2-1.5-2 1.5-2-1.5-2 1.5-2-1.5z" />
    <circle cx="10" cy="11" r="0.8" fill="currentColor" />
    <circle cx="14" cy="11" r="0.8" fill="currentColor" />
    {off && <path d="M4 4l16 16" />}
  </svg>
);

export const Speaker = ({ off }: { off: boolean }) => (
  <svg {...base} strokeWidth={2}>
    <path d="M4 10v4h4l5 4V6L8 10z" />
    {off ? <path d="M17 9l4 6M21 9l-4 6" /> : <path d="M16.5 8.5a5 5 0 0 1 0 7" />}
  </svg>
);

export const Close = () => (
  <svg {...base}>
    <path d="M6 6l12 12M18 6L6 18" />
  </svg>
);
