import { useMemo, useState, type FormEvent, type KeyboardEvent } from 'react';
import { Crosshair } from 'lucide-react';
import { subreddits } from '../shared/subreddits';

function scoreMatch(haystack: string, query: string): number {
  if (haystack === query) return 0;
  if (haystack.startsWith(query)) return 1 + (haystack.length - query.length) / 100;
  if (haystack.includes(query)) return 3 + haystack.indexOf(query) / 100;
  let matched = 0;
  let spread = 0;
  let last = -1;
  for (let index = 0; index < haystack.length && matched < query.length; index++) {
    if (haystack[index] === query[matched]) {
      spread += last < 0 ? index : index - last - 1;
      last = index;
      matched++;
    }
  }
  return matched === query.length ? 5 + spread / 100 : Infinity;
}

export function GuessField({ disabled, submit, guessed }: {
  disabled: boolean;
  submit: (name: string) => Promise<boolean>;
  guessed: string[];
}) {
  const [value, setValue] = useState('');
  const [focused, setFocused] = useState(false);
  const [cursor, setCursor] = useState(-1);
  const query = value.trim().replace(/^\/?r\//i, '').toLowerCase();
  const suggestions = useMemo(() => {
    if (!query) return [];
    return subreddits
      .filter(item => !guessed.includes(item.name))
      .map(item => ({ ...item, score: scoreMatch(item.name.toLowerCase(), query) }))
      .filter(item => Number.isFinite(item.score))
      .sort((a, b) => a.score - b.score)
      .slice(0, 6);
  }, [query, guessed]);
  const open = focused && !disabled && suggestions.length > 0;

  function choose(name: string) {
    setValue(name);
    setFocused(false);
    setCursor(-1);
  }

  function keyboard(event: KeyboardEvent<HTMLInputElement>) {
    if (event.key === 'Escape' && open) {
      event.preventDefault();
      setFocused(false);
      setCursor(-1);
    }
    if (!open) return;
    if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
      event.preventDefault();
      const last = suggestions.length - 1;
      setCursor(index => event.key === 'ArrowDown' ? (index >= last ? 0 : index + 1) : (index <= 0 ? last : index - 1));
    }
    if (event.key === 'Enter' && suggestions[cursor]) {
      event.preventDefault();
      choose(suggestions[cursor].name);
    }
  }

  async function onSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!value.trim() || disabled) return;
    setFocused(false);
    if (await submit(value)) setValue('');
  }

  return (
    <form onSubmit={onSubmit} className="guess-form" autoComplete="off">
      <div className="form-row">
        <span className="input-prefix" aria-hidden="true">r/</span>
        <input
          id="subreddit-input" value={value} disabled={disabled} maxLength={32}
          placeholder="Guess the subreddit…" role="combobox" aria-autocomplete="list"
          aria-expanded={open} aria-controls="subreddit-options"
          aria-activedescendant={open && cursor >= 0 ? `sub-option-${cursor}` : undefined}
          onKeyDown={keyboard}
          onFocus={() => setFocused(true)}
          onBlur={() => { setFocused(false); setCursor(-1); }}
          onChange={event => { setValue(event.target.value); setFocused(true); setCursor(-1); }}
        />
        <button className="solve" disabled={disabled || !value.trim()}><Crosshair size={16} /> Solve</button>
      </div>
      <ul id="subreddit-options" role="listbox" className="suggestions" hidden={!open} aria-label="Matching subreddits">
        {open && suggestions.map(({ name, category }, index) => (
          <li key={name} id={`sub-option-${index}`} role="option" aria-selected={index === cursor}
            onMouseDown={event => event.preventDefault()} onClick={() => choose(name)}>
            <span>r/{name}</span><small>{category}</small>
          </li>
        ))}
      </ul>
    </form>
  );
}
