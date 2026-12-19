import type { FaultEvent, StrideMetrics } from '@/core/analysis';
import type { GaitCycleRecord } from '@/data';

export interface GaitCycleRow {
  /** % of the gait cycle (0–100). */
  pct: number;
  mean: number;
  sd: number;
  /** [mean − SD, mean + SD] for the shaded band. */
  band: [number, number];
}

/** Rows for the gait-cycle chart (plan 3.5: mean ± 1 SD over 0–100%). */
export function gaitCycleRows(g: GaitCycleRecord | null): GaitCycleRow[] {
  if (!g) return [];
  const last = g.mean.length - 1;
  return g.mean.map((mean, k) => {
    const sd = g.sd[k] ?? 0;
    return { pct: last > 0 ? (k * 100) / last : 0, mean, sd, band: [mean - sd, mean + sd] };
  });
}

export interface StrideRow {
  /** 1-based stride number. */
  n: number;
  peak: number;
  stiff: boolean;
  hyper: boolean;
}

/** Valid strides for the per-stride chart, faults flagged. */
export function strideRows(strides: readonly StrideMetrics[]): StrideRow[] {
  return strides
    .filter((s) => s.valid)
    .map((s) => ({
      n: s.idx + 1,
      peak: s.peakSwingDeg,
      stiff: s.faults.includes('stiff-knee'),
      hyper: s.faults.includes('hyperextension'),
    }));
}

export const FAULT_LABEL: Record<FaultEvent['type'], string> = {
  'stiff-knee': 'Stiff knee',
  hyperextension: 'Hyperextension',
};

/** "31.2° (target ≥ 40°)" / "−4.1° (limit 0°)" */
export function faultValueText(f: FaultEvent): string {
  const v = (x: number) => `${x < 0 ? '−' : ''}${Math.abs(x).toFixed(1)}°`;
  return f.type === 'stiff-knee'
    ? `Peak ${v(f.valueDeg)} (target ≥ ${f.limitDeg}°)`
    : `Knee ${v(f.valueDeg)} (limit ${f.limitDeg}°)`;
}
