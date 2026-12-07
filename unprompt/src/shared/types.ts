/**
 * PenGPT's sequential pen format, normalised to the unit square.
 *
 * PenGPT (greydanus/pengpt) emits a walk of pen tokens: DOWN, eight compass moves, UP. Decoded, that
 * is a list of (x, y, pen) points. Here a drawing is flattened into one list where `penDown` says
 * whether the segment *arriving* at this point is inked: the first point of every stroke has
 * penDown = false (the pen travels there in the air), every later point of that stroke has true.
 * Coordinates are scaled so the longer side spans 0..1 and the drawing is centred; y points down.
 */
export interface StrokePoint {
  x: number; // 0.0 to 1.0
  y: number; // 0.0 to 1.0
  penDown: boolean;
}

export type Category =
  | 'animals'
  | 'objects'
  | 'food'
  | 'vehicles'
  | 'places'
  | 'nature'
  | 'music'
  | 'sport'
  | 'fantasy'
  | 'whimsy';

export interface DailyPuzzle {
  id: number;
  /** UTC day this puzzle is served ("YYYY-MM-DD"), or "practice-N" for the archive drawer. */
  date: string;
  prompt: string;
  category: Category;
  strokes: StrokePoint[];
  /** Normalised guess -> similarity 0..100, measured offline with PenGPT's SigLIP 2 text reader. */
  semanticAnchors: Record<string, number>;
  /** Normalised guess -> the first strokes PenGPT drew for that guess. */
  ghostPresets: Record<string, StrokePoint[]>;
}

/** 1 = one thing, 2 = a little scene, 3 = something that shouldn't exist. */
export type Tier = 1 | 2 | 3;
