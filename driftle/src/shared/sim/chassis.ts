import type { ChassisId } from '../livery';

/**
 * Handling + body dimensions per chassis. Differences are deliberately small so the daily
 * leaderboard stays about driving, not car choice — each car just *feels* different.
 */
export type ChassisSpec = {
  wheelbase: number;
  /** multiplier on lateral grip */
  grip: number;
  /** lateral decay rate while sliding (lower = longer slides) */
  slide: number;
  /** extra yaw authority while drifting */
  rotation: number;
  maxSteer: number;
  accel: number;
  /** fraction of MAX_SPEED */
  top: number;
  /** collision half-width */
  halfWidth: number;
  body: {
    length: number;
    width: number;
    height: number;
    cabinLength: number;
    cabinHeight: number;
    cabinOffset: number;
    wheelRadius: number;
    /** wedge nose drop (0 = boxy) */
    taper: number;
    /** kei truck flat bed */
    bed: boolean;
  };
};

export const CHASSIS_SPECS: Record<ChassisId, ChassisSpec> = {
  hatch: {
    wheelbase: 2.3,
    grip: 1,
    slide: 1.15,
    rotation: 1.12,
    maxSteer: 0.6,
    accel: 1.02,
    top: 0.97,
    halfWidth: 0.95,
    body: { length: 3.7, width: 1.8, height: 0.62, cabinLength: 1.9, cabinHeight: 0.6, cabinOffset: -0.25, wheelRadius: 0.36, taper: 0, bed: false },
  },
  sedan: {
    wheelbase: 2.75,
    grip: 0.98,
    slide: 0.85,
    rotation: 1,
    maxSteer: 0.56,
    accel: 0.98,
    top: 0.99,
    halfWidth: 1,
    body: { length: 4.5, width: 1.9, height: 0.6, cabinLength: 2.2, cabinHeight: 0.58, cabinOffset: -0.15, wheelRadius: 0.38, taper: 0, bed: false },
  },
  wedge: {
    wheelbase: 2.6,
    grip: 1.1,
    slide: 1.35,
    rotation: 0.95,
    maxSteer: 0.54,
    accel: 1.04,
    top: 1,
    halfWidth: 1.02,
    body: { length: 4.3, width: 2, height: 0.48, cabinLength: 1.7, cabinHeight: 0.42, cabinOffset: -0.35, wheelRadius: 0.37, taper: 0.28, bed: false },
  },
  kei: {
    wheelbase: 2.05,
    grip: 0.93,
    slide: 0.95,
    rotation: 1.22,
    maxSteer: 0.66,
    accel: 0.97,
    top: 0.95,
    halfWidth: 0.85,
    body: { length: 3.4, width: 1.5, height: 0.55, cabinLength: 1.25, cabinHeight: 0.95, cabinOffset: 0.85, wheelRadius: 0.32, taper: 0, bed: true },
  },
};
