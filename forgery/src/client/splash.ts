// Inline feed card: a genuine-looking copy of the piece and a button into the full game.
import { requestExpandedMode } from '@devvit/web/client';
import './fonts';
import './styles.css';
import { T, dailyCase, renderCase, type ArtifactKind } from '../shared/artifacts';

const art = document.getElementById('art')!;
const meta = document.getElementById('meta')!;
const go = document.getElementById('go') as HTMLButtonElement;
const tagline = document.getElementById('tagline')!;
const num = document.getElementById('case-num')!;

let shown: { w: number; h: number } | null = null;
const fitArt = () => {
  if (!shown) return;
  const box = art.parentElement!;
  const s = Math.min(box.clientWidth / shown.w, box.clientHeight / shown.h);
  const svg = art.querySelector('svg');
  if (!svg || !Number.isFinite(s) || s <= 0) return;
  svg.setAttribute('width', String(Math.floor(shown.w * s)));
  svg.setAttribute('height', String(Math.floor(shown.h * s)));
};
new ResizeObserver(fitArt).observe(art.parentElement!);

const show = (kind: ArtifactKind, seed: number) => {
  // The feed card shows the untouched template: the real flaws only appear in the full game.
  const r = renderCase({ kind, seed, flaws: [] }, 'normal', 's');
  art.innerHTML = `<svg viewBox="0 0 ${r.w} ${r.h}" role="img" aria-label="${T(kind).label}">${r.svg}</svg>`;
  shown = r;
  fitArt();
};

go.addEventListener('click', (e) => {
  try {
    requestExpandedMode(e, 'game');
  } catch {
    location.href = 'game.html';
  }
});

type Boot = { type: 'case' | 'fake'; num?: number; id?: string; kind: ArtifactKind | null; label?: string; forger?: string | null; done?: boolean; score?: number | null; found?: number };
fetch('/api/boot')
  .then(async (r) => {
    const b = (await r.json()) as Boot;
    if (b.type === 'fake') {
      num.textContent = '';
      tagline.textContent = `A community forgery by ${b.forger ? `u/${b.forger}` : 'an anonymous forger'}.`;
      meta.textContent = 'Can you spot what they altered?';
      go.textContent = 'Inspect the forgery';
      if (b.kind) show(b.kind, 1);
      art.style.filter = 'sepia(0.35) blur(1.2px)';
      return;
    }
    if (!b.num) {
      meta.textContent = 'No case yet.';
      go.hidden = true;
      return;
    }
    num.textContent = `#${b.num}`;
    const c = dailyCase(b.num);
    show(c.kind, c.seed);
    tagline.textContent = `Case #${b.num}: ${T(c.kind).label.toLowerCase()} · three fake details.`;
    if (b.done) {
      meta.textContent = `You scored ${b.score} (${b.found}/3 flaws). New case tomorrow.`;
      go.textContent = 'Review your case';
    }
  })
  .catch(() => {});
