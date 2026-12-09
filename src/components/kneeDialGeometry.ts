/** Geometry of the KneeDial gauge (SVG viewBox 0 0 240 160). */
export const DIAL_MIN = -10;
export const DIAL_MAX = 100;

export const CX = 120;
export const CY = 128;
export const R = 100;
export const STROKE = 18;

/** Fraction 0–1 along the dial for an angle, clamped. */
export function dialFraction(deg: number, min = DIAL_MIN, max = DIAL_MAX): number {
  return Math.min(1, Math.max(0, (deg - min) / (max - min)));
}

/** Point on the arc (SVG coords) for an angle in degrees of knee flexion. */
export function dialPoint(deg: number, radius = R): { x: number; y: number } {
  const theta = Math.PI * (1 - dialFraction(deg));
  return { x: CX + radius * Math.cos(theta), y: CY - radius * Math.sin(theta) };
}

/** SVG path for the arc between two knee angles. */
export function arcPath(fromDeg: number, toDeg: number, radius = R): string {
  const a = dialPoint(fromDeg, radius);
  const b = dialPoint(toDeg, radius);
  return `M ${a.x.toFixed(2)} ${a.y.toFixed(2)} A ${radius} ${radius} 0 0 1 ${b.x.toFixed(2)} ${b.y.toFixed(2)}`;
}

export type DialZone = 'hyper' | 'target' | 'normal' | 'none';

export function dialZone(
  value: number | null,
  swingMinDeg: number,
  hyperLimitDeg: number,
): DialZone {
  if (value === null || !Number.isFinite(value)) return 'none';
  if (value < hyperLimitDeg) return 'hyper';
  if (value >= swingMinDeg) return 'target';
  return 'normal';
}
