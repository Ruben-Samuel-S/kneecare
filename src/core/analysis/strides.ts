import type { FaultType } from './faults';
import type { GaitEvent } from './gaitEvents';

/**
 * Stride segmentation and metrics (plan Section 6.4). A stride runs from one heel strike to the
 * next. Cadence uses one-leg sensing: steps/min = 120 / stride time.
 */

export interface StrideMetrics {
  /** 0-based stride number within the session. */
  idx: number;
  /** Heel strike that starts the stride (ms). */
  tStart: number;
  /** Next heel strike (ms). */
  tEnd: number;
  /** Toe-off inside the stride, if detected (ms). */
  toeOffT: number | null;
  strideTimeS: number;
  /** steps/min */
  cadence: number;
  /** Max knee flexion in swing (deg). */
  peakSwingDeg: number;
  /** Min knee angle in stance (deg). */
  minStanceDeg: number;
  /** Max − min knee angle over the stride (deg). */
  romDeg: number;
  stancePct: number | null;
  swingPct: number | null;
  /** Plausible duration and enough samples; invalid strides are left out of KPIs.
   *  Gaps longer than maxStrideS are pauses and do not become strides at all. */
  valid: boolean;
  faults: FaultType[];
}

export interface StrideLimits {
  /** Shortest plausible stride (s). */
  minStrideS: number;
  /** Longest plausible stride (s); longer means a pause, not a stride. */
  maxStrideS: number;
  /** Fewest samples for a usable stride. */
  minSamples: number;
}

export const DEFAULT_STRIDE_LIMITS: StrideLimits = {
  minStrideS: 0.5,
  maxStrideS: 2.5,
  minSamples: 10,
};

/**
 * Metrics for one stride. `t`/`knee` hold the stride's samples (samples at or after `tEnd`
 * are ignored, so the arrays may include the closing heel-strike sample).
 */
export function computeStrideMetrics(
  idx: number,
  t: ArrayLike<number>,
  knee: ArrayLike<number>,
  tStart: number,
  tEnd: number,
  toeOffT: number | null,
  limits: StrideLimits = DEFAULT_STRIDE_LIMITS,
): StrideMetrics {
  const strideTimeS = (tEnd - tStart) / 1000;
  const to = toeOffT !== null && toeOffT > tStart && toeOffT < tEnd ? toeOffT : null;
  // Without a toe-off, assume the usual 60/40 split for stance/swing searches.
  const split = to ?? tStart + 0.6 * (tEnd - tStart);

  let max = -Infinity;
  let min = Infinity;
  let peakSwing = -Infinity;
  let minStance = Infinity;
  let n = 0;
  for (let i = 0; i < t.length; i++) {
    const ti = t[i]!;
    if (ti < tStart || ti >= tEnd) continue;
    const k = knee[i]!;
    n++;
    if (k > max) max = k;
    if (k < min) min = k;
    if (ti >= split) {
      if (k > peakSwing) peakSwing = k;
    } else if (k < minStance) {
      minStance = k;
    }
  }

  const stancePct = to !== null ? ((to - tStart) / (tEnd - tStart)) * 100 : null;
  const valid =
    n >= limits.minSamples && strideTimeS >= limits.minStrideS && strideTimeS <= limits.maxStrideS;

  return {
    idx,
    tStart,
    tEnd,
    toeOffT: to,
    strideTimeS,
    cadence: strideTimeS > 0 ? 120 / strideTimeS : NaN,
    peakSwingDeg: n ? peakSwing : NaN,
    minStanceDeg: n ? minStance : NaN,
    romDeg: n ? max - min : NaN,
    stancePct,
    swingPct: stancePct === null ? null : 100 - stancePct,
    valid,
    faults: [],
  };
}

/** Batch segmentation of a recording into strides using detected gait events. */
export function segmentStrides(
  samples: ReadonlyArray<{ t: number; knee: number }>,
  events: readonly GaitEvent[],
  limits: StrideLimits = DEFAULT_STRIDE_LIMITS,
): StrideMetrics[] {
  const hs = events.filter((e) => e.type === 'heelStrike').sort((a, b) => a.t - b.t);
  const toeOffs = events.filter((e) => e.type === 'toeOff').map((e) => e.t);
  const t = samples.map((s) => s.t);
  const knee = samples.map((s) => s.knee);
  const strides: StrideMetrics[] = [];
  for (let k = 0; k + 1 < hs.length; k++) {
    const a = hs[k]!.t;
    const b = hs[k + 1]!.t;
    if ((b - a) / 1000 > limits.maxStrideS) continue; // a pause, not a stride
    const to = toeOffs.find((x) => x > a && x < b) ?? null;
    strides.push(computeStrideMetrics(strides.length, t, knee, a, b, to, limits));
  }
  return strides;
}
