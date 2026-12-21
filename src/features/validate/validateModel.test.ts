import { compareSeries, type Series } from '@/core/analysis';
import {
  comparisonCsv,
  degreeTicks,
  offsetText,
  overlayRows,
  scatterDomain,
  thinOut,
} from './validateModel';

const series = (n: number, dt: number, y: (t: number) => number, t0 = 0): Series => {
  const t = Array.from({ length: n }, (_, i) => t0 + i * dt);
  return { t, y: t.map(y) };
};

describe('overlayRows', () => {
  it('shows every reading of a sparse reference, with a margin of brace curve', () => {
    const brace = series(1000, 20, () => 10);
    const rows = overlayRows(brace, { t: [5000, 8000], y: [1, 2] }, 500);
    expect(rows.ref).toEqual([
      { t: 5.5, reference: 1 },
      { t: 8.5, reference: 2 },
    ]);
    expect(rows.brace[0]!.t).toBe(4.5);
    expect(rows.brace.at(-1)!.t).toBe(9.5);
  });

  it('shows the first 12 s of overlap of a dense reference', () => {
    const brace = series(2000, 20, () => 10);
    const rows = overlayRows(
      brace,
      series(900, 33, () => 5),
      -3000,
    );
    expect(rows.ref[0]!.t).toBeGreaterThanOrEqual(0);
    expect(rows.ref.at(-1)!.t).toBeLessThanOrEqual(12);
    expect(rows.brace.at(-1)!.t).toBe(12);
  });

  it('breaks the brace line at a pause and copes with empty series', () => {
    const brace: Series = { t: [0, 20, 4000, 4020], y: [1, 2, 3, 4], maxGapMs: 250 };
    const rows = overlayRows(brace, { t: [0, 4020], y: [1, 4] }, 0);
    expect(rows.brace.map((r) => r.brace)).toEqual([1, 2, null, 3, 4]);
    expect(overlayRows({ t: [], y: [] }, brace, 0)).toEqual({ brace: [], ref: [] });
  });
});

it('thinOut keeps short lists and samples long ones evenly', () => {
  expect(thinOut([1, 2, 3], 5)).toEqual([1, 2, 3]);
  expect(thinOut([0, 1, 2, 3, 4, 5, 6], 3)).toEqual([0, 3, 6]);
});

it('scatterDomain is one range for both axes, rounded to 10°', () => {
  const p = (brace: number, ref: number) => ({ t: 0, brace, ref, err: brace - ref });
  expect(scatterDomain([p(-3, 4), p(58, 61)])).toEqual([-10, 70]);
  expect(scatterDomain([p(10, 10)])).toEqual([10, 20]);
  expect(scatterDomain([])).toEqual([0, 90]);
});

it('degreeTicks are evenly spaced, round and few', () => {
  expect(degreeTicks([-10, 60])).toEqual([-10, 0, 10, 20, 30, 40, 50, 60]);
  expect(degreeTicks([-20, 70])).toEqual([-20, 0, 20, 40, 60]);
  expect(degreeTicks([-90, 900])).toHaveLength(12);
});

describe('comparisonCsv', () => {
  it('writes the summary, then both clocks and the signed error per point', () => {
    const v = compareSeries(
      { t: [0, 1000, 2000], y: [12, 22, 32] },
      { t: [0, 1000], y: [20, 30] },
      1000,
    );
    const lines = comparisonCsv(v, { session: 'P-001', reference: 'Kinovea,\nwalk.csv' })
      .trim()
      .split(/\r?\n/);
    expect(lines).toEqual([
      '# session: P-001',
      '# reference: Kinovea, walk.csv',
      '# offset_ms: 1000',
      '# n: 2',
      '# mae_deg: 2',
      '# rmse_deg: 2',
      '# max_error_deg: 2',
      '# bias_deg: 2',
      '# r2: 1',
      't_reference_s,t_brace_s,brace_deg,reference_deg,error_deg',
      '0,1,22,20,2',
      '1,2,32,30,2',
    ]);
  });

  it('says n/a when a metric is undefined', () => {
    const v = compareSeries({ t: [0, 1], y: [1, 2] }, { t: [0, 1], y: [3, 3] });
    expect(comparisonCsv(v, { session: 's', reference: 'r' })).toContain('# r2: n/a');
  });
});

it('offsetText shows the sign', () => {
  expect([offsetText(1240), offsetText(-300), offsetText(0)]).toEqual([
    '+1.24 s',
    '−0.30 s',
    '0.00 s',
  ]);
});
