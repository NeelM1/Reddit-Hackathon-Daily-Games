/** Glue that turns a family's single `build` function into an ArtifactType. */
import type { ArtifactKind, ArtifactType, Category, FlawDef, Mode, Rect } from '../kit';

export type Built = { svg: string; regions: Record<string, Rect[]> };

export function makeType<S>(o: {
  kind: ArtifactKind;
  label: string;
  category: Category;
  w: number;
  h: number;
  flaws: FlawDef[];
  spec: (seed: number) => S;
  build: (s: S, flaws: readonly string[], mode: Mode, idp: string) => Built;
  title: (s: S) => string;
  facts: (s: S) => string[];
}): ArtifactType<S> {
  return {
    kind: o.kind,
    label: o.label,
    category: o.category,
    w: o.w,
    h: o.h,
    flaws: o.flaws,
    spec: o.spec,
    render: (s, f, m, idp) => o.build(s, f, m, idp).svg,
    regions: (s, f) => o.build(s, [], 'normal', 'r').regions[f] ?? [],
    title: o.title,
    facts: o.facts,
  };
}

/** Picks the flaw definitions a kind supports, in a stable order. */
export const pickFlaws = (all: Record<string, FlawDef>, ids: string[]) => ids.map((id) => all[id]!).filter(Boolean);
