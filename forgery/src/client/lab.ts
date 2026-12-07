// Dev-only lab. ?gallery shows every kind (add &flaws=all&uv for variants);
// ?kind=K&seed=N&flaws=a,b&boxes renders one piece in both modes with hit boxes.
import './fonts';
import { KINDS, T, flawRegions, renderCase } from '../shared/artifacts';

const q = new URLSearchParams(location.search);
const out = document.getElementById('out')!;
const ctl = document.getElementById('ctl')!;
const seed = Number(q.get('seed') ?? 1);

if (q.has('gallery')) {
  ctl.innerHTML = `${KINDS.length} kinds · seed ${seed} <a style="color:#9cf" href="?gallery&seed=${seed + 1}">next seed</a> <a style="color:#9cf" href="?gallery&seed=${seed}&uv">uv</a>`;
  for (const kind of KINDS) {
    const t = T(kind);
    const flaws = q.get('flaws') === 'all' ? t.flaws.filter((f) => !f.group).map((f) => f.id) : [];
    const r = renderCase({ kind, seed, flaws }, q.has('uv') ? 'uv' : 'normal', `g${kind.replace(/\W/g, '')}`);
    out.insertAdjacentHTML('beforeend', `<div class="card" style="width:300px"><a href="?kind=${kind}&seed=${seed}" style="color:#9cf">${kind}</a> <small>${t.category} · ${t.flaws.length} flaws</small><svg viewBox="0 0 ${r.w} ${r.h}">${r.svg}</svg></div>`);
  }
} else {
  const kind = q.get('kind') ?? 'banknote';
  const t = T(kind);
  const flaws = (q.get('flaws') ?? '').split(',').filter(Boolean);
  const boxes = q.has('boxes');
  ctl.innerHTML = `<a style="color:#9cf" href="?gallery&seed=${seed}">gallery</a> · ${kind}
   seed <a style="color:#9cf" href="?kind=${kind}&seed=${seed - 1}&flaws=${flaws}">-</a> ${seed} <a style="color:#9cf" href="?kind=${kind}&seed=${seed + 1}&flaws=${flaws}">+</a>
   <a style="color:#9cf" href="?kind=${kind}&seed=${seed}&flaws=${t.flaws.filter((f) => !f.group).map((f) => f.id).join(',')}&boxes">all flaws</a>
   <br>${t.flaws.map((f) => `<label><input type=checkbox data-f="${f.id}" ${flaws.includes(f.id) ? 'checked' : ''}>${f.id}</label>`).join('')}`;
  ctl.querySelectorAll('input').forEach((i) =>
    i.addEventListener('change', () => {
      const sel = [...ctl.querySelectorAll<HTMLInputElement>('input:checked')].map((x) => x.dataset.f);
      location.search = `?kind=${kind}&seed=${seed}&flaws=${sel.join(',')}${boxes ? '&boxes' : ''}`;
    }),
  );
  const spec = t.spec(seed);
  for (const mode of ['normal', 'uv'] as const) {
    const box = boxes ? flaws.flatMap((f) => flawRegions({ kind, seed, flaws }, f)).map((r) => `<rect x="${r.x}" y="${r.y}" width="${r.w}" height="${r.h}" fill="none" stroke="red" stroke-width="2"/>`).join('') : '';
    const r = renderCase({ kind, seed, flaws }, mode, mode[0]!);
    out.insertAdjacentHTML('beforeend', `<div class="card" style="width:${q.has('big') ? 1400 : 640}px"><svg viewBox="0 0 ${t.w} ${t.h}">${r.svg}${box}</svg></div>`);
  }
  out.insertAdjacentHTML('beforeend', `<div class="card"><b>${t.title(spec)}</b><ul>${t.facts(spec).map((f) => `<li>${f}</li>`).join('')}</ul></div>`);
}
