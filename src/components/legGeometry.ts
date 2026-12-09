/** Geometry of the LegFigure drawing (SVG viewBox 0 0 180 200). */
export const HIP = { x: 90, y: 14 };
export const THIGH = 78;
export const SHANK = 78;

const rad = (d: number) => (d * Math.PI) / 180;

/**
 * Joint positions (SVG coords, leg seen from the side, walking to the right).
 * `thighDeg` > 0 swings the knee forward; `kneeDeg` > 0 folds the shank backward.
 */
export function legPoints(thighDeg: number, kneeDeg: number) {
  const shankAbs = thighDeg - kneeDeg; // shank angle from vertical, + = forward
  const knee = {
    x: HIP.x + THIGH * Math.sin(rad(thighDeg)),
    y: HIP.y + THIGH * Math.cos(rad(thighDeg)),
  };
  const ankle = {
    x: knee.x + SHANK * Math.sin(rad(shankAbs)),
    y: knee.y + SHANK * Math.cos(rad(shankAbs)),
  };
  return { hip: HIP, knee, ankle };
}
