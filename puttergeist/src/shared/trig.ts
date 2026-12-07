/**
 * Deterministic direction table. Shots are sent as an integer angle (ANGLE_STEPS per turn), and
 * both the browser and the server must turn that into exactly the same vector, bit for bit,
 * or the replayed round drifts. Math.sin/cos are not specified to be identical across engines,
 * so this uses a fixed Taylor polynomial (+, *, only) which IEEE-754 makes reproducible.
 */
export const ANGLE_STEPS = 4096;
const QUARTER = ANGLE_STEPS / 4;
const HALF_PI = 1.5707963267948966;

const sinPoly = (x: number): number => {
  const x2 = x * x;
  // x - x^3/3! + x^5/5! ... up to x^17
  return (
    x *
    (1 +
      x2 *
        (-1 / 6 +
          x2 *
            (1 / 120 +
              x2 *
                (-1 / 5040 +
                  x2 * (1 / 362880 + x2 * (-1 / 39916800 + x2 * (1 / 6227020800 + x2 * (-1 / 1307674368000 + x2 / 355687428096000))))))))
  );
};

const cosPoly = (x: number): number => {
  const x2 = x * x;
  return (
    1 +
    x2 *
      (-1 / 2 +
        x2 *
          (1 / 24 +
            x2 *
              (-1 / 720 +
                x2 * (1 / 40320 + x2 * (-1 / 3628800 + x2 * (1 / 479001600 + x2 * (-1 / 87178291200 + x2 / 20922789888000)))))))
  );
};

/** Unit vector (dx, dz) for an integer angle; angle 0 points along +x, 1024 along +z. */
export const angleDir = (angle: number): [number, number] => {
  const a = ((Math.round(angle) % ANGLE_STEPS) + ANGLE_STEPS) % ANGLE_STEPS;
  const q = Math.floor(a / QUARTER);
  const x = (a - q * QUARTER) * (HALF_PI / QUARTER);
  const s = sinPoly(x);
  const c = cosPoly(x);
  if (q === 0) return [c, s];
  if (q === 1) return [-s, c];
  if (q === 2) return [-c, -s];
  return [s, -c];
};

/** Nearest integer angle for a direction (client side only, so Math.atan2 is fine). */
export const angleOf = (dx: number, dz: number): number => {
  const a = Math.round((Math.atan2(dz, dx) / (Math.PI * 2)) * ANGLE_STEPS);
  return ((a % ANGLE_STEPS) + ANGLE_STEPS) % ANGLE_STEPS;
};
