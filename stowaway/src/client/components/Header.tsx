import { Plus } from 'lucide-react';

interface Props {
  number: number;
  streak: number;
  username: string | null;
  practice: boolean;
  onHelp: () => void;
  onArchive: () => void;
}

/** Small luggage-tag mark that sits beside the wordmark. */
const TagMark = () => (
  <svg width="22" height="22" viewBox="0 0 24 24" aria-hidden="true" className="-mb-0.5">
    <path d="M4 7.5 9.5 3h10.5v18H9.5L4 16.5z" fill="#2F6B4F" />
    <circle cx="9" cy="12" r="1.8" fill="#F7F5EE" />
    <path d="M9 12C6 12 3 14 2 18" stroke="#8A5A3C" strokeWidth="1.4" fill="none" strokeLinecap="round" />
  </svg>
);

export const Header = ({ number, streak, username, practice, onHelp, onArchive }: Props) => (
  <header className="mx-auto flex w-full max-w-[1180px] items-center justify-between gap-3 px-4 pb-5 pt-5 md:px-8 md:pb-8 md:pt-9">
    <div className="flex min-w-0 items-baseline gap-3 md:gap-5">
      <h1 className="flex items-end gap-1.5 font-serif text-[26px] font-semibold leading-none tracking-tight md:text-[30px]">
        <TagMark />
        Stowaway
      </h1>
      <span className="label-caps text-ink-soft">{practice ? `Practice #${number}` : `#${number}`}</span>
      {!practice && <span className="label-caps hidden text-ink-soft sm:inline">Streak {streak}</span>}
    </div>
    <div className="flex shrink-0 items-center gap-2">
      <button
        type="button"
        onClick={onHelp}
        aria-label="How to play"
        className="grid size-8 place-items-center rounded-full border border-ink-faint/70 font-serif text-[15px] italic text-ink-soft transition-colors hover:border-ink hover:text-ink"
      >
        ?
      </button>
      <button
        type="button"
        onClick={onArchive}
        aria-label="Archive and practice"
        className="grid size-8 place-items-center rounded-full border border-ink-faint/70 text-ink-soft transition-colors hover:border-ink hover:text-ink"
      >
        <Plus size={16} strokeWidth={1.8} />
      </button>
      <span
        className="ml-1 max-w-[150px] truncate rounded-full bg-forest px-4 py-1.5 font-mono text-[13px] font-medium text-cream"
        title={username ? `Playing as u/${username}` : 'Not logged in: progress stays on this device'}
      >
        {username ? `u/${username}` : 'Guest'}
      </span>
    </div>
  </header>
);
