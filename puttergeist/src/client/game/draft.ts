import { builderPar, cleanName, type FeatureSpec, type HoleSpec, type Theme } from '../../shared/course';

/** What the builder edits; becomes a HoleSpec (with par) when tested. */
export type Draft = {
  name: string;
  theme: Theme;
  path: Array<[number, number]>;
  feats: Array<FeatureSpec | null>;
};

export const DRAFT_KEY = 'pg.draft.v1';
const SUGGESTIONS = ['Backyard Bend', 'Gnome Run', 'Lighthouse Loop', 'Teacup Turn', 'Puddle Jump', 'Garden Gauntlet', 'Hedgehog Hollow', 'Lazy River', 'Pebble Pass'];

export const emptyDraft = (): Draft => ({
  name: SUGGESTIONS[Math.floor(Math.random() * SUGGESTIONS.length)] ?? 'Backyard Bend',
  theme: 'meadow',
  path: [],
  feats: [],
});

export const loadDraft = (): Draft => {
  try {
    const raw = localStorage.getItem(DRAFT_KEY);
    if (raw) {
      const d = JSON.parse(raw) as Draft;
      if (Array.isArray(d.path) && Array.isArray(d.feats) && d.path.length === d.feats.length && typeof d.name === 'string') return d;
    }
  } catch {
    /* fresh draft */
  }
  return emptyDraft();
};

export const saveDraft = (d: Draft) => {
  try {
    localStorage.setItem(DRAFT_KEY, JSON.stringify(d));
  } catch {
    /* private mode */
  }
};

export const draftToSpec = (d: Draft): HoleSpec => ({
  v: 1,
  name: cleanName(d.name) || 'Untitled hole',
  theme: d.theme,
  par: builderPar(d),
  path: d.path,
  feats: d.feats,
  cupShift: 0,
  cupSand: 0,
});

