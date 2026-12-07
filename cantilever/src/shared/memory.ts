import type { Store } from './service';

/** In-memory Store for the local harness and tests. */
export const memoryStore = (): Store => {
  const kv = new Map<string, string>();
  const z = new Map<string, Map<string, number>>();
  const zs = (k: string) => {
    let m = z.get(k);
    if (!m) z.set(k, (m = new Map()));
    return m;
  };
  const sorted = (k: string) => [...zs(k).entries()].map(([member, score]) => ({ member, score })).sort((a, b) => b.score - a.score);
  return {
    get: async (k) => kv.get(k),
    set: async (k, v) => void kv.set(k, v),
    zAdd: async (k, member, score) => void zs(k).set(member, score),
    zScore: async (k, member) => zs(k).get(member),
    zRevRank: async (k, member) => {
      const i = sorted(k).findIndex((e) => e.member === member);
      return i < 0 ? undefined : i;
    },
    zTop: async (k, n) => sorted(k).slice(0, n),
    zCard: async (k) => zs(k).size,
  };
};
