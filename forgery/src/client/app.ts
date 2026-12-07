// Forgery: expanded view. An authenticator's desk: today's case, the fakes pile, the workshop.
import { navigateTo } from '@devvit/web/client';
import './fonts';
import './styles.css';
import { Inspector, UV_SECONDS, type MarkView, type Rect, type Reveal } from './inspector';
import { sfx, isMuted, setMuted } from './sfx';
import { CATEGORIES, KINDS, T, flawRegions, renderCase, validFlaws, type ArtifactKind, type Category } from '../shared/artifacts';
import { mrzCheck } from '../shared/artifacts/passport';
import { withLuhn, withRoutingCheck, withSumCheck } from '../shared/artifacts/docs/common';

/* ───────── types ───────── */
type Rule = { id: string; rule: string; uv: boolean };
type Info = { kind: ArtifactKind; label: string; category: Category; title: string; w: number; h: number; facts: string[]; rules: Rule[] };
type PlayView = { marks: MarkView[]; found: number; cited: number; done: boolean; score: number };
type CaseData = {
  num: number; loggedIn: boolean; username: string | null; marks: number; info: Info; svg: { normal: string; uv: string }; flawCount: number;
  play: PlayView; reveal: Reveal[] | null; stats: { played: number; solved: number }; streak: { count: number; best: number } | null; licensed: boolean;
};
type FakeData = {
  id: string; own: boolean; loggedIn: boolean; forger: string | null; title: string; marks: number; info: Info; svg: { normal: string; uv: string };
  flawCount: number; play: PlayView; reveal: Reveal[] | null; stats: { plays: number; fooled: number; caught: number };
};
type Boot = { type: 'case' | 'fake'; num?: number; id?: string; latest: number; latestUrl: string | null; loggedIn: boolean; username: string | null };
type MarkReply = { hit: boolean; cited?: boolean; region?: Rect | null; play: PlayView; reveal?: Reveal[] } & Record<string, unknown>;

/* ───────── helpers ───────── */
const $ = <T extends HTMLElement = HTMLElement>(sel: string, root: ParentNode = document) => root.querySelector<T>(sel)!;
const esc = (s: string) => s.replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]!);

async function api<T>(path: string, body?: unknown): Promise<T> {
  const r = await fetch(path, body === undefined ? undefined : { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) });
  const j = (await r.json().catch(() => ({}))) as T & { error?: string };
  if (!r.ok) throw new Error(j.error ?? `Request failed (${r.status})`);
  return j;
}

function toast(msg: string) {
  document.querySelectorAll('.toast').forEach((t) => t.remove());
  const t = document.createElement('div');
  t.className = 'toast';
  t.textContent = msg;
  document.body.appendChild(t);
  setTimeout(() => t.remove(), 3200);
}

const ICON = {
  uv: '<svg viewBox="0 0 24 24"><path d="M9 3h6l-1 6h-4z"/><path d="M8 9h8l-1 4H9z"/><path d="M12 13v2M6 18l2-2M18 18l-2-2M12 21v-2"/></svg>',
  mark: '<svg viewBox="0 0 24 24"><circle cx="12" cy="12" r="7"/><path d="M12 2v4M12 18v4M2 12h4M18 12h4"/></svg>',
  book: '<svg viewBox="0 0 24 24"><path d="M4 5a2 2 0 0 1 2-2h13v16H6a2 2 0 0 0-2 2z"/><path d="M4 19V5M8 7h7M8 11h5"/></svg>',
  share: '<svg viewBox="0 0 24 24"><path d="M4 12v7h16v-7M12 3v12M7 8l5-5 5 5"/></svg>',
  next: '<svg viewBox="0 0 24 24"><path d="M5 12h14M13 6l6 6-6 6"/></svg>',
  pen: '<svg viewBox="0 0 24 24"><path d="M4 20l4-1 11-11-3-3L5 16z"/><path d="M14 6l3 3"/></svg>',
  dice: '<svg viewBox="0 0 24 24"><rect x="4" y="4" width="16" height="16" rx="3"/><circle cx="9" cy="9" r="1.2"/><circle cx="15" cy="15" r="1.2"/><circle cx="15" cy="9" r="1.2"/><circle cx="9" cy="15" r="1.2"/></svg>',
  lock: '<svg viewBox="0 0 24 24"><rect x="5" y="11" width="14" height="10" rx="2"/><path d="M8 11V8a4 4 0 0 1 8 0v3"/></svg>',
  eye: '<svg viewBox="0 0 24 24"><path d="M2 12s4-7 10-7 10 7 10 7-4 7-10 7S2 12 2 12z"/><circle cx="12" cy="12" r="3"/></svg>',
};

/* ───────── state ───────── */
let boot: Boot;
let caseNum = 0;
let current: Inspector | null = null;
const host = $('#view');
const seenFakes: string[] = [];

function setTab(v: 'case' | 'fake' | 'workshop') {
  document.querySelectorAll<HTMLButtonElement>('.tab').forEach((t) => t.classList.toggle('on', t.dataset.tab === v));
}
function clearView() {
  current?.destroy();
  current = null;
  host.innerHTML = '';
}

/* ───────── modals ───────── */
function modal(html: string, onOpen?: (root: HTMLElement) => void) {
  const root = $('#modal-root');
  root.innerHTML = `<div class="scrim"><div class="sheet" role="dialog"><button class="close" aria-label="Close">×</button>${html}</div></div>`;
  const close = () => (root.innerHTML = '');
  $('.scrim', root).addEventListener('click', (e) => {
    if (e.target === e.currentTarget) close();
  });
  $('.close', root).addEventListener('click', close);
  onOpen?.($('.sheet', root));
  return close;
}

function helpModal() {
  modal(`<h3>How to play</h3>
    <p>You're the authenticator. Every day a new document lands on your desk: one of over sixty kinds, from passports and driving licences to wills, deeds, diplomas, cheques, tickets, paintings and posters. Three details on it are fake.</p>
    <ol>
      <li><b>Inspect.</b> Drag across the document (or hover with a mouse) to look through the loupe.</li>
      <li><b>Read the rulebook.</b> It lists the rules every genuine document follows, plus reference facts and check-digit tools.</li>
      <li><b>Use the UV lamp.</b> Some fakes only show under ultraviolet. The battery lasts ${UV_SECONDS} seconds per case.</li>
      <li><b>Mark and cite.</b> Tap a spot, press <i>Mark</i>, then tap the rule it breaks. Five marks for three flaws.</li>
    </ol>
    <h4>SCORING</h4>
    <ul><li>Flaw exposed: 100</li><li>Correct rule cited: +50</li><li>Each unused mark after a full solve: +50</li><li>Community fakes: 50 per detail, 25 per citation, 25 per unused mark</li></ul>
    <h4>THE FORGER'S WORKSHOP</h4>
    <p>Expose all three flaws in a case (or catch three community fakes) to earn your licence. Then alter one or two details on any template and send it to the fakes pile. Every Redditor it fools is a point on the Forgers board.</p>`);
}

async function boardsModal() {
  type Row = { name: string; score: number; me: boolean };
  const close = modal('<h3>Leaderboards</h3><p class="muted">Loading…</p>');
  try {
    const b = await api<{ num: number; today: Row[]; detectives: Row[]; forgers: Row[]; me: Record<string, { rank: number; score: number } | null> }>(`/api/boards?num=${caseNum || boot.latest}`);
    const table = (rows: Row[], unit: string, mine: { rank: number; score: number } | null) =>
      rows.length
        ? `<table class="board">${rows.map((r, i) => `<tr class="${r.me ? 'me' : ''}"><td>${i + 1}</td><td>u/${esc(r.name)}</td><td>${r.score} ${unit}</td></tr>`).join('')}${mine && mine.rank > rows.length ? `<tr class="me"><td>${mine.rank}</td><td>you</td><td>${mine.score} ${unit}</td></tr>` : ''}</table>`
        : '<p class="muted">Nobody yet. Be the first.</p>';
    const tabs: [string, string, string][] = [
      ['today', `Case #${b.num}`, table(b.today, 'pts', b.me.today ?? null)],
      ['detectives', 'Detectives', table(b.detectives, 'pts', b.me.detectives ?? null)],
      ['forgers', 'Forgers', `<p class="muted">One point for every Redditor fooled by your forgeries.</p>${table(b.forgers, 'fooled', b.me.forgers ?? null)}`],
    ];
    close();
    modal(`<h3>Leaderboards</h3><div class="board-tabs">${tabs.map(([k, l], i) => `<button data-k="${k}" class="${i ? '' : 'on'}">${l}</button>`).join('')}</div><div class="board-body">${tabs[0]![2]}</div>`, (root) => {
      root.querySelectorAll<HTMLButtonElement>('.board-tabs button').forEach((btn) =>
        btn.addEventListener('click', () => {
          root.querySelectorAll('.board-tabs button').forEach((x) => x.classList.remove('on'));
          btn.classList.add('on');
          $('.board-body', root).innerHTML = tabs.find((t) => t[0] === btn.dataset.k)![2];
        }),
      );
    });
  } catch (e) {
    close();
    toast((e as Error).message);
  }
}

/* ───────── rulebook ───────── */
const CALCS: { label: string; hint: string; fn: (v: string) => string }[] = [
  { label: 'Digit sum (last digit)', hint: 'digits without the check digit', fn: (v) => withSumCheck(v.replace(/\D/g, '')).slice(-1) },
  { label: 'Luhn check digit', hint: 'digits without the check digit', fn: (v) => withLuhn(v.replace(/\D/g, '')).slice(-1) },
  { label: 'Passport code (7-3-1)', hint: 'a field from the code line', fn: (v) => mrzCheck(v.toUpperCase().replace(/[^A-Z0-9<]/g, '')) },
  { label: 'Routing number (3-7-1)', hint: 'first eight digits', fn: (v) => withRoutingCheck(v.replace(/\D/g, '').slice(0, 8).padEnd(8, '0')).slice(-1) },
];

type Rulebook = { el: HTMLElement; cite: (onPick: (id: string | null) => void) => void; stopCite: () => void; open: () => void; close: () => void; markUsed: (id: string) => void };

function makeRulebook(info: Info, flawCount: number, isFake: boolean): Rulebook {
  const el = document.createElement('aside');
  el.className = 'rulebook';
  el.innerHTML = `<button class="rb-close" aria-label="Close rulebook">×</button>
    <div class="rb-head"><h3>Rulebook · ${esc(info.label)}</h3><p>${isFake ? `This forgery breaks ${flawCount} rule${flawCount > 1 ? 's' : ''}.` : `Today's document breaks exactly ${flawCount} of these rules.`}</p></div>
    <div class="rb-tabs"><button data-t="rules" class="on">Rules</button><button data-t="facts">Facts</button><button data-t="tools">Tools</button></div>
    <div class="rb-body">
      <div data-p="rules"><div class="cite-bar">Which rule does that spot break? <button data-skip>Just mark it</button></div>
        <ol class="rules">${info.rules.map((r) => `<li><button class="rule" data-id="${r.id}">${esc(r.rule)}${r.uv ? '<span class="tag">UV</span>' : ''}</button></li>`).join('')}</ol></div>
      <div data-p="facts" hidden><ul class="facts">${info.facts.map((f) => `<li>${esc(f)}</li>`).join('')}</ul><p class="muted" style="margin-top:10px">${esc(info.title)}</p></div>
      <div data-p="tools" hidden>${CALCS.map((c, i) => `<div class="calc"><label>${c.label}</label><div class="row"><input data-c="${i}" placeholder="${c.hint}" maxlength="20"><output>–</output></div></div>`).join('')}</div>
    </div>`;
  el.querySelectorAll<HTMLButtonElement>('.rb-tabs button').forEach((b) =>
    b.addEventListener('click', () => {
      el.querySelectorAll('.rb-tabs button').forEach((x) => x.classList.toggle('on', x === b));
      el.querySelectorAll<HTMLElement>('[data-p]').forEach((p) => (p.hidden = p.dataset.p !== b.dataset.t));
      sfx.click();
    }),
  );
  el.querySelectorAll<HTMLInputElement>('.calc input').forEach((inp) =>
    inp.addEventListener('input', () => {
      const out = inp.parentElement!.querySelector('output')!;
      out.textContent = inp.value.trim() ? `→ ${CALCS[Number(inp.dataset.c)]!.fn(inp.value)}` : '–';
    }),
  );
  let picker: ((id: string | null) => void) | null = null;
  const stopCite = () => {
    picker = null;
    el.classList.remove('citing');
  };
  el.querySelectorAll<HTMLButtonElement>('.rule').forEach((b) =>
    b.addEventListener('click', () => {
      if (!picker) return;
      const p = picker;
      stopCite();
      close();
      p(b.dataset.id!);
    }),
  );
  $('[data-skip]', el).addEventListener('click', () => {
    if (!picker) return;
    const p = picker;
    stopCite();
    close();
    p(null);
  });
  const open = () => el.classList.add('open');
  const close = () => el.classList.remove('open');
  $('.rb-close', el).addEventListener('click', () => {
    if (picker) {
      const p = picker;
      stopCite();
      p(null);
    }
    close();
  });
  return {
    el,
    cite(onPick) {
      picker = onPick;
      el.classList.add('citing');
      el.querySelectorAll('.rb-tabs button').forEach((x) => x.classList.toggle('on', (x as HTMLElement).dataset.t === 'rules'));
      el.querySelectorAll<HTMLElement>('[data-p]').forEach((p) => (p.hidden = p.dataset.p !== 'rules'));
      open();
    },
    stopCite,
    open,
    close,
    markUsed(id) {
      el.querySelector(`.rule[data-id="${id}"]`)?.classList.add('used');
    },
  };
}

/* ───────── the inspection desk ───────── */
type Session = {
  head: string;
  sub: string;
  info: Info;
  svg: { normal: string; uv: string };
  marks: number;
  flawCount: number;
  play: PlayView;
  reveal: Reveal[] | null;
  batteryKey: string;
  isFake: boolean;
  readonly: boolean;
  readonlyNote?: string;
  mark: (x: number, y: number, cite: string | null) => Promise<MarkReply>;
  report: (box: HTMLElement, play: PlayView, reveal: Reveal[], extra: Record<string, unknown>) => void;
};

function inspect(s: Session) {
  clearView();
  const bench = document.createElement('div');
  bench.className = 'bench';
  bench.innerHTML = `<section class="desk-area">
      <div class="docket"><div><div class="cat">${esc(s.info.category)} · ${esc(s.info.label)}</div><h2>${esc(s.head)}</h2><div class="sub">${esc(s.sub)}</div></div>
        <div class="meters"><span class="pins" aria-label="Marks left"></span><span>Exposed <b class="found">0</b>/${s.flawCount}</span><span>Cited <b class="cited">0</b></span></div></div>
      <div class="blotter"><div class="stage-host" style="width:100%"></div></div>
      <div class="tray">
        <button class="tool uv" data-uv>${ICON.uv}<span>UV lamp</span><span class="gauge"><i></i></span></button>
        <button class="tool mark" data-mark disabled>${ICON.mark}<span>Mark &amp; cite</span></button>
        <button class="tool book" data-book>${ICON.book}<span>Rulebook</span></button>
      </div>
      <p class="hint"></p>
      <div class="slips"></div>
      <div class="result"></div>
    </section>`;
  host.appendChild(bench);
  const rb = makeRulebook(s.info, s.flawCount, s.isFake);
  bench.appendChild(rb.el);
  const blotter = $('.blotter', bench);
  const pinsEl = $('.pins', bench), foundEl = $('.found', bench), citedEl = $('.cited', bench), hint = $('.hint', bench), slips = $('.slips', bench);
  const markBtn = $<HTMLButtonElement>('[data-mark]', bench), uvBtn = $<HTMLButtonElement>('[data-uv]', bench), gauge = $('.gauge i', bench);
  let play = s.play;
  let busy = false;
  const drawPins = () => {
    pinsEl.innerHTML = Array.from({ length: s.marks }, (_, i) => {
      const m = play.marks[i];
      return `<span class="pin ${m ? (m.cited ? 'cited' : m.hit ? 'hit' : 'miss') : ''}"></span>`;
    }).join('');
    foundEl.textContent = String(play.found);
    citedEl.textContent = String(play.cited ?? 0);
  };
  const defaultHint = () => (play.done ? '' : s.readonly ? (s.readonlyNote ?? '') : 'Drag over the document to look through the loupe. Tap a spot to aim.');
  const ins = new Inspector($('.stage-host', bench), {
    w: s.info.w,
    h: s.info.h,
    svg: s.svg,
    marks: [...play.marks],
    done: play.done || s.readonly,
    batteryKey: s.batteryKey,
    onTarget: (has) => {
      markBtn.disabled = !has || busy;
      hint.textContent = has ? 'Spot aimed. Press Mark & cite, or tap somewhere else.' : defaultHint();
    },
    onUv: (on, battery) => {
      uvBtn.classList.toggle('on', on);
      blotter.classList.toggle('uv-on', on);
      gauge.style.transform = `scaleX(${battery / UV_SECONDS})`;
      uvBtn.disabled = battery <= 0.05;
      if (battery <= 0.05) $('span', uvBtn).textContent = 'Lamp is flat';
    },
  });
  current = ins;
  gauge.style.transform = `scaleX(${ins.battery / UV_SECONDS})`;
  if (!ins.canUv()) {
    uvBtn.disabled = true;
    $('span', uvBtn).textContent = 'Lamp is flat';
  }
  hint.textContent = defaultHint();
  drawPins();
  sfx.paper();

  const slip = (cls: string, html: string, pts = '') => {
    const d = document.createElement('div');
    d.className = `slip ${cls}`;
    d.innerHTML = `${html}${pts ? `<span class="pts">${pts}</span>` : ''}`;
    slips.appendChild(d);
  };
  // Replay earlier marks as slips.
  play.marks.forEach((m, i) => slip(m.cited ? 'cited' : m.hit ? 'hit' : '', `<b>#${i + 1}</b> ${m.hit ? (m.cited ? 'Discrepancy confirmed · rule cited' : 'Discrepancy confirmed') : 'No discrepancy at that spot'}`));

  const finish = (reveal: Reveal[], extra: Record<string, unknown> = {}) => {
    const foundIds = new Set<string>(reveal.filter((r) => r.found).map((r) => r.id));
    ins.finish(reveal, foundIds);
    markBtn.disabled = true;
    markBtn.style.display = 'none';
    rb.stopCite();
    hint.textContent = 'The lamp still works for a look around.';
    const all = foundIds.size === s.flawCount;
    const stamp = document.createElement('div');
    stamp.className = `slam ${all ? '' : 'green'}`;
    stamp.textContent = all ? 'FORGERY' : foundIds.size ? 'PART-EXPOSED' : 'PASSED AS GENUINE';
    $('.stage', bench).appendChild(stamp);
    sfx.stamp();
    blotter.classList.add('shake');
    setTimeout(() => blotter.classList.remove('shake'), 320);
    const box = $('.result', bench);
    box.innerHTML = '';
    s.report(box, play, reveal, { ...extra, found: foundIds });
    setTimeout(() => box.scrollIntoView({ behavior: 'smooth', block: 'start' }), 500);
  };

  uvBtn.addEventListener('click', () => {
    ins.setUv(!ins.uv);
    sfx.lamp(ins.uv);
  });
  $('[data-book]', bench).addEventListener('click', () => rb.open());
  markBtn.addEventListener('click', () => {
    if (!ins.target || busy) return;
    sfx.click();
    const { x, y } = ins.target;
    hint.textContent = 'Now tap the rule that spot breaks.';
    markBtn.disabled = true;
    rb.cite(async (cite) => {
      busy = true;
      try {
        const r = await s.mark(x, y, cite);
        play = r.play;
        ins.addMark({ x: Math.round(x), y: Math.round(y), hit: r.hit, cited: !!r.cited }, r.region ?? null);
        drawPins();
        const n = play.marks.length;
        if (r.hit) {
          sfx.good();
          if (r.cited && cite) rb.markUsed(cite);
          slip(r.cited ? 'cited' : 'hit', `<b>#${n}</b> Discrepancy confirmed${r.cited ? ' · rule cited' : cite ? ' · wrong rule cited' : ''}`, r.cited ? '+150' : '+100');
          hint.textContent = r.cited ? 'Exposed, and the right rule. +150' : 'Exposed! +100';
        } else {
          sfx.bad();
          slip('', `<b>#${n}</b> No discrepancy at that spot`);
          hint.textContent = 'Nothing wrong there. That mark is spent.';
        }
        if (navigator.vibrate) navigator.vibrate(r.hit ? 30 : [20, 40, 20]);
        if (r.play.done && r.reveal) setTimeout(() => finish(r.reveal!, r), 350);
      } catch (e) {
        toast((e as Error).message);
        markBtn.disabled = false;
      } finally {
        busy = false;
      }
    });
  });
  if (play.done && s.reveal) {
    ins.finish(s.reveal, new Set(s.reveal.filter((r) => r.found).map((r) => r.id)));
    markBtn.style.display = 'none';
    const box = $('.result', bench);
    s.report(box, play, s.reveal, { found: new Set(s.reveal.filter((r) => r.found).map((r) => r.id)) });
  } else if (s.readonly && s.reveal) {
    ins.finish(s.reveal, new Set());
    markBtn.style.display = 'none';
  }
}

function revealList(reveal: Reveal[], found: Set<string>) {
  return `<ul class="reveals">${reveal.map((r, i) => `<li><span class="n ${found.has(r.id) ? 'ok' : ''}">${i + 1}</span><span>${esc(r.reveal)}${r.uv ? '<span class="tag">UV</span>' : ''}${found.has(r.id) ? '' : ' <span class="muted">(missed)</span>'}</span></li>`).join('')}</ul>`;
}

function ledger(rows: [string, string][], total: string) {
  return `<table class="ledger">${rows.map(([a, b]) => `<tr><td>${a}</td><td>${b}</td></tr>`).join('')}<tr class="total"><td>Total</td><td>${total}</td></tr></table>`;
}

/* ───────── today's case ───────── */
async function openCase(num: number) {
  setTab('case');
  caseNum = num;
  clearView();
  host.innerHTML = '<p class="boot">Fetching the case file…</p>';
  let d: CaseData;
  try {
    d = await api<CaseData>(`/api/case?num=${num}`);
  } catch (e) {
    host.innerHTML = `<div class="card"><h3>No case on the desk</h3><p>${esc((e as Error).message)}</p></div>`;
    return;
  }
  $('#case-chip').textContent = `CASE #${num}`;
  const isLatest = num === boot.latest;
  inspect({
    head: `Case #${num}: ${d.info.label}`,
    sub: d.info.title,
    info: d.info,
    svg: d.svg,
    marks: d.marks,
    flawCount: d.flawCount,
    play: d.play,
    reveal: d.reveal,
    batteryKey: `forgery:uv:case:${num}`,
    isFake: false,
    readonly: !d.loggedIn,
    readonlyNote: 'Log in to Reddit to mark flaws.',
    mark: (x, y, cite) => api('/api/case/mark', { num, x, y, cite }),
    report: (box, play, reveal, extra) => {
      const found = extra.found as Set<string>;
      const all = found.size === d.flawCount;
      const streak = (extra.streak as CaseData['streak']) ?? d.streak;
      const rank = extra.rank as { rank: number; of: number } | undefined;
      const licensed = (extra.licensed as boolean | undefined) ?? d.licensed;
      const unused = d.marks - play.marks.length;
      box.innerHTML = `<div class="card report">
        <div class="stampline"><span class="verdict-stamp ${all ? '' : 'red'}">${all ? 'CASE CLOSED' : 'CASE UNRESOLVED'}</span>
          <span class="ui">Shift report · Case #${num}${rank ? ` · #${rank.rank} of ${rank.of} today` : ''}${streak?.count ? ` · ${streak.count}-case streak` : ''}</span></div>
        ${ledger(
          [
            [`Flaws exposed (${play.found} × 100)`, String(play.found * 100)],
            [`Rules cited (${play.cited ?? 0} × 50)`, String((play.cited ?? 0) * 50)],
            [`Unused marks (${all ? unused : 0} × 50)`, String(all ? unused * 50 : 0)],
          ],
          `${play.score} pts`,
        )}
        ${revealList(reveal, found)}
        <div class="actions">
          <button class="btn" data-share>${ICON.share} Share result</button>
          <button class="btn brass" data-workshop>${licensed ? ICON.pen : ICON.lock} Forger's Workshop</button>
          <button class="btn ghost" data-community>${ICON.eye} The fakes pile</button>
        </div>
        ${!isLatest && boot.latestUrl ? `<p class="muted" style="margin-top:12px">This is an older case. <a href="#" data-latest>Open today's case</a></p>` : ''}
      </div>`;
      box.querySelector('[data-share]')?.addEventListener('click', async (e) => {
        const b = e.currentTarget as HTMLButtonElement;
        b.disabled = true;
        try {
          toast((await api<{ message: string }>('/api/share', { num })).message);
        } catch (err) {
          toast((err as Error).message);
          b.disabled = false;
        }
      });
      $('[data-workshop]', box).addEventListener('click', () => openWorkshop());
      $('[data-community]', box).addEventListener('click', () => openCommunity());
      box.querySelector('[data-latest]')?.addEventListener('click', (e) => {
        e.preventDefault();
        if (boot.latestUrl) navigateTo(boot.latestUrl);
      });
    },
  });
}

/* ───────── the fakes pile ───────── */
async function openCommunity(id?: string) {
  setTab('fake');
  clearView();
  host.innerHTML = '<p class="boot">Pulling a forgery from the pile…</p>';
  try {
    if (!id) {
      const n = await api<{ id: string | null }>(`/api/fake/next?skip=${seenFakes.join(',')}`);
      if (!n.id) {
        host.innerHTML = `<div class="card"><h3>The pile is empty</h3><p>You've inspected every community forgery there is. Make one of your own, and check back later.</p><div class="actions"><button class="btn brass" data-w>${ICON.pen} Forger's Workshop</button></div></div>`;
        $('[data-w]', host).addEventListener('click', () => openWorkshop());
        return;
      }
      id = n.id;
    }
    const d = await api<FakeData>(`/api/fake?id=${encodeURIComponent(id)}`);
    if (!seenFakes.includes(id)) seenFakes.push(id);
    const fid = id;
    const by = d.forger ? `u/${d.forger}` : 'an anonymous forger';
    $('#case-chip').textContent = 'COMMUNITY';
    inspect({
      head: d.title ? `“${d.title}”` : `A ${d.info.label.toLowerCase()} from the pile`,
      sub: `Forged by ${by} · ${d.flawCount} altered detail${d.flawCount > 1 ? 's' : ''} · ${d.marks} marks`,
      info: d.info,
      svg: d.svg,
      marks: d.marks,
      flawCount: d.flawCount,
      play: d.play,
      reveal: d.reveal,
      batteryKey: `forgery:uv:fake:${fid}`,
      isFake: true,
      readonly: d.own || !d.loggedIn,
      readonlyNote: d.own ? `Your own forgery: ${d.stats.fooled} fooled, ${d.stats.caught} caught.` : 'Log in to Reddit to mark flaws.',
      mark: (x, y, cite) => api('/api/fake/mark', { id: fid, x, y, cite }),
      report: (box, play, reveal, extra) => {
        const found = extra.found as Set<string>;
        const caught = (extra.caught as boolean | undefined) ?? found.size === d.flawCount;
        const stats = (extra.stats as FakeData['stats'] | undefined) ?? d.stats;
        box.innerHTML = `<div class="card report">
          <div class="stampline"><span class="verdict-stamp ${caught ? '' : 'red'}">${caught ? 'CAUGHT' : 'FOOLED'}</span>
          <span class="ui">${caught ? `+${play.score} detective pts` : `${esc(by)} scores a point off you`} · ${stats.plays} inspected · ${stats.fooled} fooled</span></div>
          ${revealList(reveal, found)}
          <div class="actions"><button class="btn red" data-next>${ICON.next} Next forgery</button><button class="btn brass" data-w>${ICON.pen} Make your own</button></div>
        </div>`;
        $('[data-next]', box).addEventListener('click', () => openCommunity());
        $('[data-w]', box).addEventListener('click', () => openWorkshop());
      },
    });
  } catch (e) {
    host.innerHTML = `<div class="card"><h3>Couldn't open that forgery</h3><p>${esc((e as Error).message)}</p></div>`;
  }
}

/* ───────── workshop ───────── */
type Mine = { fakes: { id: string; kind: ArtifactKind; seed: number; flaws: string[]; title: string; plays: number; fooled: number; caught: number; posted: boolean }[]; forgedToday: number; left: number; licensed: boolean };

async function openWorkshop() {
  setTab('workshop');
  clearView();
  $('#case-chip').textContent = 'WORKSHOP';
  host.innerHTML = '<p class="boot">Unlocking the workshop…</p>';
  let mine: Mine;
  try {
    mine = await api<Mine>('/api/mine');
  } catch (e) {
    host.innerHTML = `<div class="card"><p>${esc((e as Error).message)}</p></div>`;
    return;
  }
  if (!boot.loggedIn) {
    host.innerHTML = `<div class="card locked">${ICON.lock}<h3>Log in to forge</h3><p>The workshop needs a Reddit account so your fakes can earn you points.</p></div>`;
    return;
  }
  if (!mine.licensed) {
    host.innerHTML = `<div class="card locked">${ICON.lock}<h3>Forger's licence required</h3><p>Expose all three flaws in an official case, or catch three community fakes, to earn your licence.</p><div class="actions" style="justify-content:center"><button class="btn red" data-case>Back to the case</button><button class="btn ghost" data-com>${ICON.eye} The fakes pile</button></div></div>`;
    $('[data-case]', host).addEventListener('click', () => openCase(caseNum || boot.latest));
    $('[data-com]', host).addEventListener('click', () => openCommunity());
    return;
  }
  let cat: Category = CATEGORIES[(boot.latest || 1) % CATEGORIES.length]!;
  const kindsOf = (c: Category) => KINDS.filter((k) => T(k).category === c);
  if (!kindsOf(cat).length) cat = 'Identity';
  let kind: ArtifactKind = kindsOf(cat)[0]!;
  let seed = Math.floor(Math.random() * 1e9);
  let picked: string[] = [];
  let uv = false;
  let show = true;
  host.innerHTML = `<div class="bench">
    <section class="desk-area">
      <div class="docket"><div><div class="cat">Forger's Workshop</div><h2 class="wk-title"></h2><div class="sub">${mine.left} of 3 forgeries left today</div></div></div>
      <div class="blotter"><div class="pv"></div></div>
      <div class="preview-tools"><button class="tool" data-reroll>${ICON.dice}<span>New template</span></button><button class="tool uv" data-uvp>${ICON.uv}<span>UV view</span></button><button class="tool" data-show>${ICON.eye}<span>Hide changes</span></button></div>
      <div class="card"><h3>Your forgeries</h3><ul class="mine"></ul></div>
    </section>
    <aside class="rulebook kit" style="position:sticky"><div class="rb-head"><h3>Forger's kit</h3><p>Pick a template, alter one or two details, and send it to the pile.</p></div>
      <div class="rb-body">
        <h4>1 · DOCUMENT</h4><div class="cats">${CATEGORIES.filter((c) => kindsOf(c).length).map((c) => `<button data-cat="${c}">${c}</button>`).join('')}</div><div class="kinds"></div>
        <h4>2 · ALTERATIONS (PICK 1 OR 2)</h4><ul class="alts"></ul>
        <h4>3 · TITLE (OPTIONAL)</h4><input class="field" maxlength="48" placeholder="e.g. The Midnight Florin">
        <div class="actions"><button class="btn red" data-forge ${mine.left ? '' : 'disabled'}>${ICON.pen} Forge it</button></div>
      </div></aside></div>`;
  // The kit is always visible on the workshop page, also on phones.
  const kit = $('.kit', host);
  kit.style.position = 'static';
  kit.style.transform = 'none';
  kit.style.maxHeight = 'none';
  const pv = $('.pv', host), alts = $('.alts', host), forgeBtn = $<HTMLButtonElement>('[data-forge]', host);
  const draw = () => {
    host.querySelectorAll<HTMLButtonElement>('[data-cat]').forEach((b) => b.classList.toggle('on', b.dataset.cat === cat));
    $('.kinds', host).innerHTML = kindsOf(cat).map((k) => `<button data-kind="${k}" class="${k === kind ? 'on' : ''}">${esc(T(k).label)}</button>`).join('');
    host.querySelectorAll<HTMLButtonElement>('[data-kind]').forEach((b) =>
      b.addEventListener('click', () => {
        kind = b.dataset.kind!;
        picked = [];
        seed = Math.floor(Math.random() * 1e9);
        sfx.paper();
        draw();
      }),
    );
    $('.wk-title', host).textContent = T(kind).label;
    const c = { kind, seed, flaws: picked };
    const r = renderCase(c, uv ? 'uv' : 'normal', 'w');
    const boxes = show ? picked.flatMap((f) => flawRegions(c, f)).map((b) => `<rect x="${b.x - 8}" y="${b.y - 8}" width="${b.w + 16}" height="${b.h + 16}" rx="8" fill="none" stroke="#ff3b2f" stroke-width="4" stroke-dasharray="12 7"/>`).join('') : '';
    pv.innerHTML = `<svg viewBox="0 0 ${r.w} ${r.h}" width="${r.w}" height="${r.h}">${r.svg}${boxes}</svg>`;
    $('[data-uvp]', host).classList.toggle('on', uv);
    $('[data-show] span', host).textContent = show ? 'Hide changes' : 'Show changes';
    alts.innerHTML = T(kind)
      .flaws.map((f) => {
        const on = picked.includes(f.id);
        const dis = !on && (picked.length >= 2 || !validFlaws(kind, [...picked, f.id], 1, 2));
        return `<li><label class="${dis ? 'dis' : ''}"><input type="checkbox" data-f="${f.id}" ${on ? 'checked' : ''} ${dis ? 'disabled' : ''}><span><span class="nm">${esc(f.name)}${f.uv ? '<span class="tag">UV</span>' : ''}</span><span class="rl">Breaks: ${esc(f.rule)}</span></span></label></li>`;
      })
      .join('');
    alts.querySelectorAll<HTMLInputElement>('input').forEach((i) =>
      i.addEventListener('change', () => {
        picked = i.checked ? [...picked, i.dataset.f!] : picked.filter((x) => x !== i.dataset.f);
        sfx.click();
        draw();
      }),
    );
    forgeBtn.disabled = !mine.left || !picked.length;
  };
  host.querySelectorAll<HTMLButtonElement>('[data-cat]').forEach((b) =>
    b.addEventListener('click', () => {
      cat = b.dataset.cat as Category;
      kind = kindsOf(cat)[0]!;
      picked = [];
      draw();
    }),
  );
  $('[data-reroll]', host).addEventListener('click', () => {
    seed = Math.floor(Math.random() * 1e9);
    sfx.paper();
    draw();
  });
  $('[data-uvp]', host).addEventListener('click', () => {
    uv = !uv;
    sfx.lamp(uv);
    draw();
  });
  $('[data-show]', host).addEventListener('click', () => {
    show = !show;
    draw();
  });
  forgeBtn.addEventListener('click', async () => {
    forgeBtn.disabled = true;
    try {
      const title = $<HTMLInputElement>('.field', host).value;
      const r = await api<{ id: string; left: number }>('/api/forge', { kind, seed, flaws: picked, title });
      sfx.stamp();
      forged(r.id);
    } catch (e) {
      toast((e as Error).message);
      forgeBtn.disabled = false;
    }
  });
  draw();
  drawMine(mine);
}

function forged(id: string) {
  void openWorkshop();
  modal(`<h3>Forgery complete</h3><p>Your fake is in the pile with your username on it. Every Redditor it fools is a point on the Forgers board.</p>
    <p class="muted">Want more eyes on it? Put it up as its own post in the subreddit (one a day).</p>
    <div class="actions"><button class="btn red" data-post>${ICON.share} Post it to the subreddit</button><button class="btn ghost" data-more>Forge another</button></div>`, (root) => {
    $('[data-post]', root).addEventListener('click', async (e) => {
      const b = e.currentTarget as HTMLButtonElement;
      b.disabled = true;
      try {
        const r = await api<{ url: string; message: string }>('/api/forge/post', { id });
        toast(r.message);
        navigateTo(r.url);
      } catch (err) {
        toast((err as Error).message);
        b.disabled = false;
      }
    });
    $('[data-more]', root).addEventListener('click', () => ($('#modal-root').innerHTML = ''));
  });
}

function drawMine(mine: Mine) {
  const ul = $('.mine', host);
  if (!mine.fakes.length) {
    ul.innerHTML = '<li class="muted">Nothing forged yet.</li>';
    return;
  }
  ul.innerHTML = mine.fakes
    .map((f, i) => {
      if (!KINDS.includes(f.kind)) return '';
      const r = renderCase({ kind: f.kind, seed: f.seed, flaws: f.flaws }, 'normal', `m${i}`);
      return `<li><span class="thumb"><svg viewBox="0 0 ${r.w} ${r.h}">${r.svg}</svg></span><span class="meta"><b>${esc(f.title || T(f.kind).label)}</b><span class="muted">${f.fooled} fooled · ${f.caught} caught · ${f.plays} inspected</span></span>
        ${f.posted ? '<span class="muted ui">posted</span>' : `<button class="btn ghost" data-post="${f.id}" style="padding:6px 10px;font-size:13px">Post</button>`}</li>`;
    })
    .join('');
  ul.querySelectorAll<HTMLButtonElement>('[data-post]').forEach((b) =>
    b.addEventListener('click', async () => {
      b.disabled = true;
      try {
        const r = await api<{ url: string; message: string }>('/api/forge/post', { id: b.dataset.post });
        toast(r.message);
        navigateTo(r.url);
      } catch (e) {
        toast((e as Error).message);
        b.disabled = false;
      }
    }),
  );
}

/* ───────── boot ───────── */
document.querySelectorAll<HTMLButtonElement>('.tab').forEach((t) =>
  t.addEventListener('click', () => {
    sfx.click();
    const v = t.dataset.tab;
    if (v === 'case') void openCase(caseNum || boot.latest);
    else if (v === 'fake') void openCommunity();
    else void openWorkshop();
  }),
);
const soundBtn = $('#btn-sound');
soundBtn.classList.toggle('off', isMuted());
soundBtn.addEventListener('click', () => {
  setMuted(!isMuted());
  soundBtn.classList.toggle('off', isMuted());
  sfx.click();
});
$('#btn-help').addEventListener('click', helpModal);
$('#btn-boards').addEventListener('click', () => void boardsModal());
addEventListener('resize', () => current?.fit());

(async () => {
  try {
    boot = await api<Boot>('/api/boot');
  } catch (e) {
    host.innerHTML = `<div class="card"><p>${esc((e as Error).message)}</p></div>`;
    return;
  }
  if (boot.type === 'fake' && boot.id) {
    caseNum = boot.latest;
    void openCommunity(boot.id);
  } else if (boot.num) {
    void openCase(boot.num);
  } else {
    host.innerHTML = '<div class="card"><h3>No cases yet</h3><p>A moderator can open the first case from the subreddit menu.</p></div>';
  }
})();
