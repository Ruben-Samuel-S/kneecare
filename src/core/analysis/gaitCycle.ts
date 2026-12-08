/**
 * Gait-cycle curves (plan Section 6.6): each stride resampled to 101 points (0–100% of the
 * cycle), then mean ± SD across strides.
 */

export const GAIT_CYCLE_POINTS = 101;

/**
 * Linear resampling of one stride over [tStart, tEnd] to `points` evenly spaced values.
 * Times outside the samples take the nearest end value. Returns NaNs if there are no samples.
 */
export function resampleStride(
  t: ArrayLike<number>,
  y: ArrayLike<number>,
  tStart: number,
  tEnd: number,
  points = GAIT_CYCLE_POINTS,
): Float64Array {
  const out = new Float64Array(points);
  const n = Math.min(t.length, y.length);
  if (n === 0 || tEnd <= tStart) return out.fill(NaN);
  let j = 0;
  for (let k = 0; k < points; k++) {
    const tq = tStart + ((tEnd - tStart) * k) / (points - 1);
    while (j < n - 1 && t[j + 1]! <= tq) j++;
    if (tq <= t[0]!) out[k] = y[0]!;
    else if (j >= n - 1) out[k] = y[n - 1]!;
    else {
      const t0 = t[j]!;
      const t1 = t[j + 1]!;
      const f = t1 > t0 ? (tq - t0) / (t1 - t0) : 0;
      out[k] = y[j]! + f * (y[j + 1]! - y[j]!);
    }
  }
  return out;
}

export interface GaitCycleStats {
  mean: Float64Array;
  /** Sample SD (n − 1); zeros when n = 1. */
  sd: Float64Array;
  n: number;
}

/** Mean ± SD across resampled curves of equal length. NaNs when there are no curves. */
export function gaitCycleStats(
  curves: readonly ArrayLike<number>[],
  points = GAIT_CYCLE_POINTS,
): GaitCycleStats {
  const n = curves.length;
  const mean = new Float64Array(points);
  const sd = new Float64Array(points);
  if (n === 0) return { mean: mean.fill(NaN), sd: sd.fill(NaN), n };
  for (let k = 0; k < points; k++) {
    let s = 0;
    for (const c of curves) s += c[k]!;
    const m = s / n;
    let v = 0;
    for (const c of curves) v += (c[k]! - m) ** 2;
    mean[k] = m;
    sd[k] = n > 1 ? Math.sqrt(v / (n - 1)) : 0;
  }
  return { mean, sd, n };
}
