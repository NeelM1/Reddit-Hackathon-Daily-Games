/**
 * Headless check of the game service: avatar hides, ballots of three, one-minute finds,
 * server-side hit checks and the least-found ranking. Run: npm run verify
 */
import { readFileSync } from 'node:fs';
import { avatarFromPng } from '../src/shared/avatar';
import { worldBounds } from '../src/shared/figure';
import { ballot, avatarFor, finishFind, keys, registerScene, startFind, state, submit, top, type Store } from '../src/shared/service';

function memoryStore(): Store {
  const kv = new Map<string, string>(), z = new Map<string, Map<string, number>>(), hs = new Map<string, Map<string, string>>();
  const zs = (k: string) => z.get(k) ?? (z.set(k, new Map()), z.get(k)!);
  const hm = (k: string) => hs.get(k) ?? (hs.set(k, new Map()), hs.get(k)!);
  const sorted = (k: string, rev: boolean) => [...zs(k)].sort((a, b) => (rev ? b[1] - a[1] : a[1] - b[1]) || a[0].localeCompare(b[0]));
  return {
    get: async (k) => kv.get(k), set: async (k, v) => void kv.set(k, v), del: async (k) => void kv.delete(k),
    zAdd: async (k, m, s) => void zs(k).set(m, s),
    zIncrBy: async (k, m, by) => { const v = (zs(k).get(m) ?? 0) + by; zs(k).set(m, v); return v; },
    zScore: async (k, m) => zs(k).get(m), zRem: async (k, m) => void zs(k).delete(m),
    zRange: async (k, a, b, rev) => { const all = sorted(k, !!rev); return all.slice(a, b < 0 ? all.length + b + 1 : b + 1).map(([member, score]) => ({ member, score })); },
    zRevRank: async (k, m) => { const i = sorted(k, true).findIndex(([x]) => x === m); return i < 0 ? undefined : i; },
    zCard: async (k) => zs(k).size,
    hIncrBy: async (k, f, by) => { const v = Number(hm(k).get(f) ?? 0) + by; hm(k).set(f, String(v)); return v; },
    hSet: async (k, f, v) => void hm(k).set(f, v), hGetAll: async (k) => Object.fromEntries(hs.get(k) ?? []),
  };
}

let fails = 0;
const ok = (cond: unknown, msg: string) => { console.log(`${cond ? 'ok  ' : 'FAIL'} ${msg}`); if (!cond) fails++; };

const s = memoryStore();
const av = avatarFromPng(readFileSync(new URL('../tools/local/test-avatar.png', import.meta.url)))!;
ok(av && av.aspect > 0.3 && av.aspect < 1, `avatar processed (aspect ${av.aspect.toFixed(2)})`);
await registerScene(s, 1);
const PAINT = 'data:image/jpeg;base64,AAAA';
const users = ['a', 'b', 'c', 'd', 'e'];
const pos: Record<string, { x: number; y: number }> = {};
for (const [i, u] of users.entries()) {
  await avatarFor(s, `t2_${u}`, async () => av);
  pos[u] = { x: 150 + i * 220, y: 450 };
  const [code] = await submit(s, `t2_${u}`, u, 1, { kind: 'avatar', mask: 'forged', x: pos[u]!.x, y: 450, size: 200, rot: 0, flip: false, paint: PAINT, metal: 0, rough: 0 });
  ok(code === 200, `${u} hides as an avatar`);
}
const hideOf = async (u: string) => JSON.parse((await s.get(keys.hide((await s.get(keys.entry(1, `t2_${u}`)))!)))!);
const ha = await hideOf('a');
ok(ha.kind === 'avatar' && ha.mask === av.mask, 'server uses its own avatar mask, not the client one');

const [bc0] = await ballot(s, 't2_zz', 1);
ok(bc0 === 403, 'must hide before finding');

const [, b1] = (await ballot(s, 't2_a', 1)) as [number, { cards: { id: string; status: string }[] }];
ok(b1.cards.length === 3, 'dealt three hides');
ok(!b1.cards.some((c) => c.id === ha.id), 'never dealt your own hide');
const [, again] = (await ballot(s, 't2_a', 1)) as [number, { cards: { id: string }[] }];
ok(JSON.stringify(again.cards.map((c) => c.id)) === JSON.stringify(b1.cards.map((c) => c.id)), 'ballot is stable until finished');

// find card 0 with a hit at its centre, miss card 1, card 2 times out with no shots
const ids = b1.cards.map((c) => c.id);
for (const [i, id] of ids.entries()) {
  const [code, st] = (await startFind(s, 't2_a', 1, { id })) as [number, { findId: string; hide: { x: number; y: number } & Parameters<typeof worldBounds>[0] }];
  ok(code === 200, `start find ${i + 1}`);
  const [code2] = await startFind(s, 't2_a', 1, { id });
  ok(code2 === 409, 'one go per hide');
  const b = worldBounds(st.hide);
  const shots = i === 0 ? [{ x: 40, y: 40, t: 1000 }, { x: (b.x0 + b.x1) / 2, y: b.y0 + (b.y1 - b.y0) * 0.55, t: 5200 }] : i === 1 ? [{ x: 10, y: 10, t: 3000 }] : [];
  const [, r] = (await finishFind(s, 't2_a', { findId: st.findId, shots })) as [number, { found: number | null }];
  ok(i === 0 ? r.found === 5200 : r.found === null, i === 0 ? 'hit on the body counts, at 5.2s' : 'miss / no shots = got away');
}
const [, cheat] = (await finishFind(s, 't2_a', { findId: 'nope', shots: [] })) as [number, unknown];
ok(!!cheat, 'unknown attempt rejected');
const [, more] = (await ballot(s, 't2_a', 1, true)) as [number, { cards: { id: string }[]; more: boolean }];
ok(more.cards.length === 1 && !ids.includes(more.cards[0]!.id), 'three more deals only untried hides');

const [, t] = (await top(s, 1)) as [number, { ranked: { hide: { id: string }; stats: { attempts: number; found: number } }[] }];
ok(t.ranked.length === 3, 'three hides ranked after one attempt each');
ok(t.ranked[t.ranked.length - 1]!.hide.id === ids[0], 'the found hide ranks last');
const [, stA] = (await state(s, `t2_a`, 'a', 1)) as [number, { finds: { tries: number; found: number } }];
ok(stA.finds.tries === 3 && stA.finds.found === 1, 'state counts your finds');
const [, avNone] = [0, await avatarFor(s, 't2_noav', async () => null)];
ok(avNone === null, 'no avatar -> null (white body fallback)');

console.log(fails ? `\n${fails} FAILED` : '\nall passed');
process.exit(fails ? 1 : 0);
