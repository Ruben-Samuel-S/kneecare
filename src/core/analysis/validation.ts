import type { Sample } from '@/core/protocol';
import { pearson } from './stats';

/**
 * Validation against a reference (goniometer or Kinovea), plan Section 6.7:
 * align the two series by cross-correlation, then MAE, RMSE and max error.
 * Convention: offsetMs is added to reference times, so brace(t + offset) ≈ ref(t).
 * Error = brace − reference.
 */

export interface Series {
  /** Times (ms), ascending. */
  t: ArrayLike<number>;
  /** Angles (deg). */
  y: ArrayLike<number>;
  /** Never interpolate across a gap longer than this (ms), e.g. a paused recording. */
  maxGapMs?: number;
}

/** Longest gap in the brace data that is still bridged: a few lost packets, not a pause. */
export const BRACE_MAX_GAP_MS = 250;

/** Knee angle of a recording, time in ms from its first sample (out-of-order samples dropped). */
export function braceKneeSeries(samples: readonly Sample[]): Series {
  const t: number[] = [];
  const y: number[] = [];
  const t0 = samples[0]?.t ?? 0;
  for (const s of samples) {
    const rel = s.t - t0;
    if (t.length && rel <= t[t.length - 1]!) continue;
    t.push(rel);
    y.push(s.knee);
  }
  return { t, y, maxGapMs: BRACE_MAX_GAP_MS };
}

/** Linear interpolation at time tq. NaN outside the series, in a gap, or if it is empty. */
export function interpolateAt(s: Series, tq: number): number {
  const n = Math.min(s.t.length, s.y.length);
  if (n === 0 || tq < s.t[0]! || tq > s.t[n - 1]!) return NaN;
  let lo = 0;
  let hi = n - 1;
  while (hi - lo > 1) {
    const mid = (lo + hi) >> 1;
    if (s.t[mid]! <= tq) lo = mid;
    else hi = mid;
  }
  const t0 = s.t[lo]!;
  const t1 = s.t[hi]!;
  if (tq === t0 || t1 === t0) return s.y[lo]!;
  if (tq === t1) return s.y[hi]!;
  if (s.maxGapMs !== undefined && t1 - t0 > s.maxGapMs) return NaN;
  return s.y[lo]! + ((tq - t0) / (t1 - t0)) * (s.y[hi]! - s.y[lo]!);
}

export interface ComparedPoint {
  /** Reference time (ms). */
  t: number;
  brace: number;
  ref: number;
  /** brace − ref */
  err: number;
}

/** Pair every reference point with the brace value at t + offset (points outside are dropped). */
export function pairSeries(brace: Series, ref: Series, offsetMs = 0): ComparedPoint[] {
  const out: ComparedPoint[] = [];
  const n = Math.min(ref.t.length, ref.y.length);
  for (let i = 0; i < n; i++) {
    const b = interpolateAt(brace, ref.t[i]! + offsetMs);
    if (Number.isNaN(b)) continue;
    out.push({ t: ref.t[i]!, brace: b, ref: ref.y[i]!, err: b - ref.y[i]! });
  }
  return out;
}

export interface AlignOptions {
  /** Search ± this lag (ms). */
  maxLagMs: number;
  /** Coarse search step (ms); refined to 1 ms around the best lag. */
  stepMs: number;
  /** Minimum overlapping points for a lag to count. */
  minPoints: number;
  /**
   * Minimum overlap as a share of the most that could overlap. Without it, a wide search can
   * settle on a lag where only a few points overlap and correlate perfectly by chance.
   */
  minOverlap: number;
}

export const DEFAULT_ALIGN_OPTIONS: AlignOptions = {
  maxLagMs: 2000,
  stepMs: 20,
  minPoints: 5,
  minOverlap: 0.5,
};

/** Reference points used in the coarse scan; the final refinement uses all of them. */
const COARSE_POINTS = 400;

const spanMs = (s: Series, n: number) => (n > 1 ? s.t[n - 1]! - s.t[0]! : 0);

/** Every k-th point, so at most about `max` remain. */
function thin(s: Series, max: number): Series {
  const n = Math.min(s.t.length, s.y.length);
  const k = Math.ceil(n / max);
  if (k <= 1) return s;
  const t: number[] = [];
  const y: number[] = [];
  for (let i = 0; i < n; i += k) {
    t.push(s.t[i]!);
    y.push(s.y[i]!);
  }
  return { t, y };
}

export interface Alignment {
  offsetMs: number;
  /** Pearson correlation at that offset. */
  correlation: number;
}

/** Offset that maximises correlation between brace and reference. Null if it cannot be found. */
export function alignByCrossCorrelation(
  brace: Series,
  ref: Series,
  options: Partial<AlignOptions> = {},
): Alignment | null {
  const o = { ...DEFAULT_ALIGN_OPTIONS, ...options };
  const refN = Math.min(ref.t.length, ref.y.length);
  const refSpan = spanMs(ref, refN);
  const braceSpan = spanMs(brace, Math.min(brace.t.length, brace.y.length));
  // A long video can only overlap a short recording for the recording's length.
  const possible = refSpan > 0 ? Math.min(1, braceSpan / refSpan) : 1;

  const scorer = (r: Series) => {
    const need = Math.max(o.minPoints, o.minOverlap * possible * r.t.length);
    return (lag: number): number => {
      const pairs = pairSeries(brace, r, lag);
      if (pairs.length < need) return NaN;
      return pearson(
        pairs.map((p) => p.brace),
        pairs.map((p) => p.ref),
      );
    };
  };

  // 1. Coarse scan.
  const score = scorer(thin(ref, COARSE_POINTS));
  const lags: number[] = [];
  const rs: number[] = [];
  for (let lag = -o.maxLagMs; lag <= o.maxLagMs; lag += o.stepMs) {
    lags.push(lag);
    rs.push(score(lag));
  }
  const at = (i: number) => (Number.isFinite(rs[i]) ? rs[i]! : -Infinity);
  const maxR = Math.max(...rs.map((_, i) => at(i)));
  if (!Number.isFinite(maxR)) return null;

  // 2. Gait is nearly periodic, so peaks one stride apart can fit almost equally well.
  //    Among correlation peaks within TIE of the best, take the one nearest zero offset:
  //    device clocks are usually close.
  const TIE = 1e-3;
  let pick = -1;
  for (let i = 0; i < rs.length; i++) {
    const isPeak = at(i) >= at(i - 1) && at(i) >= at(i + 1) && at(i) >= maxR - TIE;
    if (isPeak && (pick < 0 || Math.abs(lags[i]!) < Math.abs(lags[pick]!))) pick = i;
  }

  // 3. Refine to 1 ms around the chosen peak (strict maximum).
  const fine = scorer(ref);
  const centre = lags[pick]!;
  const atCentre = fine(centre);
  let best: Alignment = {
    offsetMs: centre,
    correlation: Number.isFinite(atCentre) ? atCentre : rs[pick]!,
  };
  for (let lag = centre - o.stepMs; lag <= centre + o.stepMs; lag++) {
    const r = fine(lag);
    if (Number.isFinite(r) && r > best.correlation) best = { offsetMs: lag, correlation: r };
  }
  return best;
}

export interface ValidationResult {
  n: number;
  /** Mean absolute error (deg). */
  mae: number;
  /** Root mean square error (deg). */
  rmse: number;
  /** Largest absolute error (deg). */
  maxErr: number;
  /** Mean signed error, brace − ref (deg). */
  bias: number;
  /** Squared Pearson correlation, brace vs reference. */
  r2: number;
  offsetMs: number;
  points: ComparedPoint[];
}

/** Compare brace and reference at a given offset. Metrics are NaN when nothing overlaps. */
export function compareSeries(brace: Series, ref: Series, offsetMs = 0): ValidationResult {
  const points = pairSeries(brace, ref, offsetMs);
  const n = points.length;
  if (n === 0) {
    return { n, mae: NaN, rmse: NaN, maxErr: NaN, bias: NaN, r2: NaN, offsetMs, points };
  }
  let abs = 0;
  let sq = 0;
  let max = 0;
  let sum = 0;
  for (const p of points) {
    const a = Math.abs(p.err);
    abs += a;
    sq += p.err * p.err;
    sum += p.err;
    if (a > max) max = a;
  }
  const r = pearson(
    points.map((p) => p.brace),
    points.map((p) => p.ref),
  );
  return {
    n,
    mae: abs / n,
    rmse: Math.sqrt(sq / n),
    maxErr: max,
    bias: sum / n,
    r2: Number.isFinite(r) ? r * r : NaN,
    offsetMs,
    points,
  };
}

/** Auto-align then compare; falls back to offset 0 if alignment is not possible. */
export function validateAgainstReference(
  brace: Series,
  ref: Series,
  options?: Partial<AlignOptions>,
): ValidationResult & { correlation: number | null } {
  const a = alignByCrossCorrelation(brace, ref, options);
  return { ...compareSeries(brace, ref, a?.offsetMs ?? 0), correlation: a?.correlation ?? null };
}
