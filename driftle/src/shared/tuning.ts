/** Simulation runs at a fixed 60 Hz on every device. */
export const PHYSICS_HZ = 60;
export const PHYSICS_DT = 1 / PHYSICS_HZ;

/** Ghosts are recorded every 4th physics step. */
export const GHOST_HZ = 15;
export const GHOST_STRIDE = PHYSICS_HZ / GHOST_HZ;

/** Absolute top speed (m/s). Gear 5 redline. */
export const MAX_SPEED = 44;
export const MS_TO_MPH = 2.236936;

/** Upper speed bound of each gear (m/s); gear n covers (GEAR_TOPS[n-2], GEAR_TOPS[n-1]]. */
export const GEAR_TOPS = [11, 19, 27, 35.5, MAX_SPEED] as const;

/** Max ghosts sent to a client (excluding the player's own PB ghost). */
export const MAX_SWARM = 30;

/** Ghost payloads larger than this are rejected (≈ 2 minutes of driving). */
export const MAX_GHOST_CHARS = 24_000;

/** Runs longer than this are not ranked. */
export const MAX_RUN_MS = 120_000;
