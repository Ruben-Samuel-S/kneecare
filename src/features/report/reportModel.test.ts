import type { StrideMetrics } from '@/core/analysis';
import { faultValueText, gaitCycleRows, strideRows } from './reportModel';

describe('report model', () => {
  it('turns the stored gait cycle into chart rows with a ±SD band', () => {
    expect(gaitCycleRows(null)).toEqual([]);
    const rows = gaitCycleRows({ mean: [0, 30, 10], sd: [1, 2, 0], n: 4 });
    expect(rows).toEqual([
      { pct: 0, mean: 0, sd: 1, band: [-1, 1] },
      { pct: 50, mean: 30, sd: 2, band: [28, 32] },
      { pct: 100, mean: 10, sd: 0, band: [10, 10] },
    ]);
  });

  it('keeps valid strides and flags their faults', () => {
    const base = { valid: true, peakSwingDeg: 50, faults: [] } as unknown as StrideMetrics;
    const rows = strideRows([
      { ...base, idx: 0 },
      { ...base, idx: 1, valid: false },
      { ...base, idx: 2, peakSwingDeg: 31, faults: ['stiff-knee'] },
      { ...base, idx: 3, faults: ['hyperextension'] },
    ]);
    expect(rows).toEqual([
      { n: 1, peak: 50, stiff: false, hyper: false },
      { n: 3, peak: 31, stiff: true, hyper: false },
      { n: 4, peak: 50, stiff: false, hyper: true },
    ]);
  });

  it('describes a fault against its limit', () => {
    const f = { t: 0, strideIdx: 0 };
    expect(faultValueText({ ...f, type: 'stiff-knee', valueDeg: 31.24, limitDeg: 40 })).toBe(
      'Peak 31.2° (target ≥ 40°)',
    );
    expect(faultValueText({ ...f, type: 'hyperextension', valueDeg: -4.06, limitDeg: 0 })).toBe(
      'Knee −4.1° (limit 0°)',
    );
  });
});
