// Checks 200 daily cases plus every flaw on 60 seeds per kind:
// each flaw changes the render (in the right mode), has an in-bounds click box, and a click
// in the middle of its box is judged as that flaw.
import { KINDS, T, dailyCase, flawRegions, judge, renderCase, validFlaws } from '../src/shared/artifacts';

let problems = 0;
const bad = (msg: string) => {
  problems++;
  if (problems < 40) console.log('✗', msg);
};

for (let n = 1; n <= 200; n++) {
  const c = dailyCase(n);
  if (c.flaws.length !== 3) bad(`case #${n}: ${c.flaws.length} flaws`);
  if (!validFlaws(c.kind, c.flaws, 3, 3)) bad(`case #${n}: invalid combo ${c.flaws}`);
  if (c.flaws.filter((f) => T(c.kind).flaws.find((d) => d.id === f)?.uv).length > 1) bad(`case #${n}: >1 UV flaw`);
}

for (const kind of KINDS) {
  const t = T(kind);
  for (let seed = 1; seed <= 60; seed++) {
    const g = { normal: renderCase({ kind, seed, flaws: [] }, 'normal').svg, uv: renderCase({ kind, seed, flaws: [] }, 'uv').svg };
    for (const f of t.flaws) {
      const c = { kind, seed, flaws: [f.id] };
      const mode = f.uv ? 'uv' : 'normal';
      if (renderCase(c, mode).svg === g[mode]) bad(`${kind}#${seed} ${f.id}: no visible change in ${mode}`);
      if (f.uv && renderCase(c, 'normal').svg !== g.normal) bad(`${kind}#${seed} ${f.id}: UV flaw visible without UV`);
      const rs = flawRegions(c, f.id);
      if (!rs.length) bad(`${kind}#${seed} ${f.id}: no regions`);
      for (const r of rs) {
        if (r.x < -20 || r.y < -20 || r.x + r.w > t.w + 20 || r.y + r.h > t.h + 20 || r.w <= 0 || r.h <= 0) bad(`${kind}#${seed} ${f.id}: region out of bounds ${JSON.stringify(r)}`);
        if (judge(c, r.x + r.w / 2, r.y + r.h / 2, []) !== f.id) bad(`${kind}#${seed} ${f.id}: centre click not judged`);
      }
      if (/flaw|fake|forg/i.test(renderCase(c, mode).svg)) bad(`${kind}#${seed} ${f.id}: markup leaks a hint`);
    }
  }
}

// Daily cases: the three flaws' boxes shouldn't overlap so much that one click finds two.
for (let n = 1; n <= 200; n++) {
  const c = dailyCase(n);
  for (const f of c.flaws) {
    const r = flawRegions(c, f)[0]!;
    const got = judge(c, r.x + r.w / 2, r.y + r.h / 2, []);
    if (got !== f) bad(`case #${n}: centre of ${f} judged as ${got}`);
  }
}

console.log(problems ? `${problems} problem(s)` : 'all good');
process.exit(problems ? 1 : 0);
