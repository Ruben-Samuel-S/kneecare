import type { FaultEvent } from './faults';
import { mean, meanOrNull, sampleSd } from './stats';
import type { StrideMetrics } from './strides';

/** Session-level numbers for the report header, KPI cards and progress charts. */
export interface SessionSummary {
  durationS: number;
  /** Valid strides (used for every mean below). */
  strideCount: number;
  /** All detected strides, including implausible ones. */
  totalStrides: number;
  meanCadence: number | null;
  meanPeakSwingDeg: number | null;
  sdPeakSwingDeg: number | null;
  meanMinStanceDeg: number | null;
  meanRomDeg: number | null;
  meanStancePct: number | null;
  stiffKneeCount: number;
  hyperextensionCount: number;
  /** % of valid strides with at least one fault. */
  faultRatePct: number | null;
}

export function summarizeSession(
  strides: readonly StrideMetrics[],
  faults: readonly FaultEvent[],
  durationS: number,
): SessionSummary {
  const valid = strides.filter((s) => s.valid);
  const peaks = valid.map((s) => s.peakSwingDeg);
  return {
    durationS,
    strideCount: valid.length,
    totalStrides: strides.length,
    meanCadence: meanOrNull(valid.map((s) => s.cadence)),
    meanPeakSwingDeg: meanOrNull(peaks),
    sdPeakSwingDeg: peaks.length ? sampleSd(peaks) : null,
    meanMinStanceDeg: meanOrNull(valid.map((s) => s.minStanceDeg)),
    meanRomDeg: meanOrNull(valid.map((s) => s.romDeg)),
    meanStancePct: meanOrNull(valid.map((s) => s.stancePct ?? NaN)),
    stiffKneeCount: faults.filter((f) => f.type === 'stiff-knee').length,
    hyperextensionCount: faults.filter((f) => f.type === 'hyperextension').length,
    faultRatePct: valid.length
      ? (valid.filter((s) => s.faults.length > 0).length / valid.length) * 100
      : null,
  };
}

/** Live KPI row (plan 3.4). */
export interface LiveKpis {
  strides: number;
  /** Mean cadence of the last 4 valid strides (steps/min). */
  cadence: number | null;
  lastPeakSwingDeg: number | null;
  /** ROM of the last valid stride (deg). */
  romDeg: number | null;
  stiffKneeCount: number;
  hyperextensionCount: number;
  faultRatePct: number | null;
}

export function liveKpis(
  strides: readonly StrideMetrics[],
  faults: readonly FaultEvent[],
): LiveKpis {
  const valid = strides.filter((s) => s.valid);
  const last = valid.at(-1);
  const recent = valid.slice(-4);
  return {
    strides: valid.length,
    cadence: recent.length ? mean(recent.map((s) => s.cadence)) : null,
    lastPeakSwingDeg: last?.peakSwingDeg ?? null,
    romDeg: last?.romDeg ?? null,
    stiffKneeCount: faults.filter((f) => f.type === 'stiff-knee').length,
    hyperextensionCount: faults.filter((f) => f.type === 'hyperextension').length,
    faultRatePct: valid.length
      ? (valid.filter((s) => s.faults.length > 0).length / valid.length) * 100
      : null,
  };
}
