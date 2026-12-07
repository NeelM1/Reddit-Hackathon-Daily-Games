import { showToast } from '@devvit/web/client';
import { addDays, bestPath, EPOCH_DAY, guessError, MAX_LEN, msUntilRollover, startForDay, TARGET } from '../shared/ladder';
import { shareText } from '../shared/share';
import type { StateResponse } from '../shared/api';
import { connect, pickDay, type Backend } from './backend';

const $ = <T extends HTMLElement = HTMLElement>(s: string): T => {
  const el = document.querySelector<T>(s);
  if (!el) throw new Error(`missing ${s}`);
  return el;
};

const DAY = pickDay();
let backend: Backend;
let S: StateResponse;
let typed = '';
let busy = false;
let justWon = false;

/* ───────── board ───────── */
const board = $('#board');
const wrap = $('#boardWrap');

const rowEl = (word: string, cls = ''): HTMLElement => {
  const r = document.createElement('div');
  r.className = `row ${cls}`;
  for (let i = 0; i < word.length; i++) {
    const t = document.createElement('div');
    t.className = `tile${word[i] === TARGET[i] ? ' hit' : ''}`;
    t.textContent = word[i] ?? '';
    r.appendChild(t);
  }
  return r;
};

const render = (popLast = false): void => {
  const { guesses, done } = S.game;
  board.replaceChildren(rowEl(S.start));
  guesses.forEach((g, i) => board.appendChild(rowEl(g, done && justWon && i === guesses.length - 1 ? 'win' : '')));
  if (!done) {
    const prev = guesses.at(-1) ?? S.start;
    const n = Math.min(MAX_LEN, Math.max(prev.length, typed.length + 1));
    const r = document.createElement('div');
    r.className = 'row';
    r.id = 'live';
    for (let i = 0; i < n; i++) {
      const t = document.createElement('div');
      t.className =
        'tile' +
        (i < typed.length ? '' : ' empty') +
        (i === typed.length ? ' cursor' : '') +
        (popLast && i === typed.length - 1 ? ' pop' : '');
      t.textContent = typed[i] ?? '';
      r.appendChild(t);
    }
    board.appendChild(r);
  }
  wrap.scrollTop = wrap.scrollHeight;
};

/* ───────── feedback ───────── */
let toastT: ReturnType<typeof setTimeout> | undefined;
const toast = (msg: string, ms = 1400): void => {
  const t = $('#toast');
  t.textContent = msg;
  t.classList.add('show');
  clearTimeout(toastT);
  toastT = setTimeout(() => t.classList.remove('show'), ms);
};
const shake = (): void => {
  const r = document.querySelector('#live');
  if (!r) return;
  r.classList.remove('shake');
  void (r as HTMLElement).offsetWidth;
  r.classList.add('shake');
};
const anyOpen = (): boolean => !!document.querySelector('.overlay.open');

/* ───────── input ───────── */
const press = (k: string): void => {
  if (!S || S.game.done || busy || anyOpen()) return;
  if (k === 'ENTER') return void submit();
  if (k === 'BACK') {
    typed = typed.slice(0, -1);
    return render();
  }
  if (/^[A-Z]$/.test(k) && typed.length < MAX_LEN) {
    typed += k;
    render(true);
  }
};

const submit = async (): Promise<void> => {
  const prev = S.game.guesses.at(-1) ?? S.start;
  const e = guessError(prev, typed);
  if (e) {
    shake();
    return toast(e);
  }
  busy = true;
  try {
    S = await backend.guess(typed);
    typed = '';
    justWon = S.game.done;
    render();
    if (S.game.done) setTimeout(openStats, 900);
  } catch (err) {
    shake();
    toast(err instanceof Error ? err.message : 'Something went wrong');
  } finally {
    busy = false;
  }
};

const KB: string[][] = [[...'QWERTYUIOP'], [...'ASDFGHJKL'], ['ENTER', ...'ZXCVBNM', 'BACK']];
$('#kb').innerHTML = KB.map(
  (r) =>
    `<div class="krow">${r
      .map(
        (k) =>
          `<button class="key${k.length > 1 ? ' wide' : ''}" data-k="${k}" aria-label="${k === 'BACK' ? 'Backspace' : k}">${
            k === 'ENTER' ? 'Enter' : k === 'BACK' ? '&#9003;' : k
          }</button>`
      )
      .join('')}</div>`
).join('');
$('#kb').addEventListener('click', (e) => {
  const b = (e.target as HTMLElement).closest<HTMLButtonElement>('.key');
  if (b?.dataset.k) {
    press(b.dataset.k);
    b.blur();
  }
});
document.addEventListener('keydown', (e) => {
  if (e.ctrlKey || e.metaKey || e.altKey) return;
  if (e.key === 'Escape') return closeAll();
  if (e.key === 'Enter') {
    e.preventDefault();
    if (!anyOpen()) press('ENTER');
  } else if (e.key === 'Backspace') press('BACK');
  else if (/^[a-z]$/i.test(e.key)) press(e.key.toUpperCase());
});

/* ───────── modals ───────── */
const open = (id: string): void => {
  closeAll();
  $(id).classList.add('open');
};
function closeAll(): void {
  document.querySelectorAll('.overlay.open').forEach((o) => o.classList.remove('open'));
}
document.querySelectorAll<HTMLElement>('.overlay').forEach((o) =>
  o.addEventListener('click', (e) => {
    const t = e.target as HTMLElement;
    if (t === o || t.closest('.close')) closeAll();
  })
);
$('#btnPlay').onclick = closeAll;
$('#btnHelp').onclick = () => open('#mHelp');
$('#btnStats').onclick = () => openStats();
$('#btnYest').onclick = () => {
  const y = addDays(DAY, -1);
  if (y < EPOCH_DAY) {
    $('#yest').innerHTML = `<p style="text-align:center">This is the very first Reddle. Check back tomorrow!</p>`;
  } else {
    const p = bestPath(startForDay(y));
    $('#yest').innerHTML = `<p class="big">${p[0]} <small>to</small> ${TARGET}</p>
      <p style="text-align:center">The best solution was <b>${p.length - 1} guesses</b>:</p>
      <div class="path">${p.map((w) => `<span>${w}</span>`).join('')}</div>`;
  }
  open('#mYest');
};

const copy = async (text: string): Promise<void> => {
  try {
    await navigator.clipboard.writeText(text);
    toast('Copied results to clipboard');
  } catch {
    // Some Reddit webviews block the async clipboard API; fall back to a hidden textarea.
    const ta = document.createElement('textarea');
    ta.value = text;
    ta.style.cssText = 'position:fixed;opacity:0';
    document.body.appendChild(ta);
    ta.select();
    const ok = document.execCommand('copy');
    ta.remove();
    toast(ok ? 'Copied results to clipboard' : 'Could not copy on this device');
  }
};

function openStats(): void {
  const { game, stats, community, best, start, number } = S;
  const R = $('#result');
  if (game.done) {
    R.innerHTML = `<h2>Congratulations!</h2><p class="big">${start} <small>to</small> ${TARGET}</p>
      <p>You used <b>${game.guesses.length} guesses.</b><br>The best solution was <b>${best} guesses.</b></p>
      <div class="modal-actions">
        ${backend.remote ? '<button class="btn" id="post">Post as comment</button>' : ''}
        <button class="link" id="copy">Copy results</button>
      </div>`;
    $('#copy').onclick = () => void copy(shareText(number, start, best, game.guesses));
    const post = document.querySelector<HTMLButtonElement>('#post');
    if (post) {
      post.onclick = async () => {
        post.disabled = true;
        try {
          const msg = await backend.share();
          showToast({ text: msg, appearance: 'success' });
          toast(msg, 2200);
        } catch (e) {
          toast(e instanceof Error ? e.message : 'Could not post', 2200);
          post.disabled = false;
        }
      };
    }
  } else {
    R.innerHTML = `<h2>Statistics</h2><p class="big">${start} <small>to</small> ${TARGET}</p>
      <p>Today's best solution takes <b>${best} guesses.</b> Keep climbing!</p>`;
  }
  const today = number;
  $('#sW').textContent = String(stats.wins);
  $('#sA').textContent = (stats.wins ? stats.extra / stats.wins : 0).toFixed(2);
  $('#sC').textContent = String(stats.last === today || stats.last === today - 1 ? stats.cur : 0);
  $('#sB').textContent = String(stats.best);
  const max = Math.max(1, ...stats.dist);
  const mine = game.done ? Math.min(6, game.guesses.length - best) : -1;
  $('#bars').innerHTML = stats.dist
    .map(
      (n, i) =>
        `<div class="bar${i === mine ? ' me' : ''}"><i>${i === 6 ? '6+' : i}</i><div><span style="width:${
          n ? (n / max) * 100 : 0
        }%">${n}</span></div></div>`
    )
    .join('');
  $('#community').textContent = community.solved
    ? `${community.solved} of ${community.players} redditors solved #${number}, averaging ${(community.extraSum / community.solved).toFixed(1)} extra guesses.`
    : community.players
      ? `${community.players} redditors are climbing #${number}. Nobody has reached the top yet.`
      : '';
  open('#mStats');
}

const tick = (): void => {
  const s = Math.floor(msUntilRollover() / 1000);
  $('#cd').textContent = `${Math.floor(s / 3600)}:${String(Math.floor(s / 60) % 60).padStart(2, '0')}:${String(s % 60).padStart(2, '0')}`;
};
setInterval(tick, 1000);
tick();

/* ───────── boot ───────── */
const seenHelp = (): boolean => {
  try {
    if (localStorage.getItem('reddle:seenHelp')) return true;
    localStorage.setItem('reddle:seenHelp', '1');
  } catch {
    /* ignore */
  }
  return false;
};

(async () => {
  $('#sub').textContent = `#… : ${startForDay(DAY)}`;
  ({ backend, state: S } = await connect(DAY));
  $('#sub').textContent = `#${S.number}: ${S.start}`;
  render();
  if (!seenHelp()) open('#mHelp');
  else if (S.game.done) openStats();
})();
