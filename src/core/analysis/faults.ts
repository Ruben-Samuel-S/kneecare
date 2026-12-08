import type { Targets } from '@/core/protocol';
import type { StrideMetrics } from './strides';

/**
 * Fault rules (plan Section 6.5), the same as the firmware's:
 * - stiff knee: peak swing flexion < the patient's target → cue at the next heel strike
 * - hyperextension: knee < limit during stance for 40 ms → immediate cue, with 2° hysteresis
 */

export type FaultType = 'stiff-knee' | 'hyperextension';

export interface FaultEvent {
  type: FaultType;
  /** When the fault fired (ms): the closing heel strike, or when persistence was met. */
  t: number;
  /** Peak swing flexion (stiff knee) or knee angle (hyperextension), deg. */
  valueDeg: number;
  /** Target or limit it was compared with, deg. */
  limitDeg: number;
  /** Stride the fault belongs to (null until that stride completes). */
  strideIdx: number | null;
}

export const HYPEREXTENSION_PERSIST_MS = 40;
export const HYPEREXTENSION_HYSTERESIS_DEG = 2;

export function isStiffKnee(stride: StrideMetrics, targets: Targets): boolean {
  return stride.valid && stride.peakSwingDeg < targets.swingMinDeg;
}

/** Stiff-knee fault for a completed stride, or null. */
export function stiffKneeFault(stride: StrideMetrics, targets: Targets): FaultEvent | null {
  if (!isStiffKnee(stride, targets)) return null;
  return {
    type: 'stiff-knee',
    t: stride.tEnd,
    valueDeg: stride.peakSwingDeg,
    limitDeg: targets.swingMinDeg,
    strideIdx: stride.idx,
  };
}

/**
 * Streaming hyperextension detector. Fires once when the knee stays below the limit during
 * stance for `persistMs`; re-arms only after the knee rises above limit + hysteresis.
 */
export class HyperextensionDetector {
  private limit: number;
  private readonly persistMs: number;
  private readonly hysteresis: number;
  private belowSince: number | null = null;
  private armed = true;

  constructor(
    limitDeg: number,
    persistMs = HYPEREXTENSION_PERSIST_MS,
    hysteresisDeg = HYPEREXTENSION_HYSTERESIS_DEG,
  ) {
    this.limit = limitDeg;
    this.persistMs = persistMs;
    this.hysteresis = hysteresisDeg;
  }

  setLimit(limitDeg: number): void {
    this.limit = limitDeg;
  }

  push(t: number, kneeDeg: number, inStance: boolean): FaultEvent | null {
    if (inStance && kneeDeg < this.limit) {
      this.belowSince ??= t;
      if (this.armed && t - this.belowSince >= this.persistMs) {
        this.armed = false;
        return {
          type: 'hyperextension',
          t,
          valueDeg: kneeDeg,
          limitDeg: this.limit,
          strideIdx: null,
        };
      }
      return null;
    }
    this.belowSince = null;
    if (kneeDeg > this.limit + this.hysteresis) this.armed = true;
    return null;
  }

  reset(): void {
    this.belowSince = null;
    this.armed = true;
  }
}

const fmt = (deg: number) => `${deg.toFixed(0)}°`;

/** Short alert text for the live toast stack, e.g. "Stiff knee: peak 31° < target 40°". */
export function faultMessage(f: FaultEvent): string {
  return f.type === 'stiff-knee'
    ? `Stiff knee: peak ${fmt(f.valueDeg)} < target ${fmt(f.limitDeg)}`
    : `Hyperextension: knee ${fmt(f.valueDeg)} < limit ${fmt(f.limitDeg)}`;
}

export const FAULT_LABEL: Record<FaultType, string> = {
  'stiff-knee': 'Stiff knee',
  hyperextension: 'Hyperextension',
};
