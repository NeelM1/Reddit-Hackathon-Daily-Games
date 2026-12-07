import { defaultPaint, PaintJob } from './paint';

/** A car: body style + a full-body pixel paint job (see shared/paint.ts). */
export const CHASSIS = [
  { id: 'hatch', name: 'Hatchback', blurb: 'Short wheelbase, flicks into slides' },
  { id: 'sedan', name: 'Sedan', blurb: 'Long and stable, holds a drift forever' },
  { id: 'wedge', name: 'Wedge GT', blurb: 'Low, wide, pure grip' },
  { id: 'kei', name: 'Pickup', blurb: 'Tall, twitchy, absolutely unhinged' },
] as const;

export type ChassisId = (typeof CHASSIS)[number]['id'];

export type Livery = {
  chassis: ChassisId;
  paint: string;
};

export const isChassisId = (v: unknown): v is ChassisId => CHASSIS.some((c) => c.id === v);

export const sanitizeLivery = (input: unknown): Livery | null => {
  if (typeof input !== 'object' || input === null) return null;
  const chassis: unknown = Reflect.get(input, 'chassis');
  const paint: unknown = Reflect.get(input, 'paint');
  if (!isChassisId(chassis) || typeof paint !== 'string') return null;
  const job = PaintJob.decode(paint);
  if (!job) return null;
  return { chassis, paint: job.encode() };
};

export const parseLivery = (raw: string | undefined | null): Livery | null => {
  if (!raw) return null;
  try {
    return sanitizeLivery(JSON.parse(raw));
  } catch {
    return null;
  }
};

/** Deterministic default so every new driver already has a distinct-looking car. */
export const defaultLivery = (seedText: string): Livery => {
  let h = 0;
  for (let i = 0; i < seedText.length; i++) h = (Math.imul(h, 31) + seedText.charCodeAt(i)) >>> 0;
  const chassis = CHASSIS[h % CHASSIS.length]?.id ?? 'hatch';
  return { chassis, paint: defaultPaint(seedText).encode() };
};

/** Base coat color of a livery (for UI swatches and minimaps). */
export const baseColor = (livery: Livery): string => PaintJob.decode(livery.paint)?.palette[0] ?? '#ef4444';
