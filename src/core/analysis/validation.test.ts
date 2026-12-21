import { simulate } from '@/test/gaitHelpers';
import { parseReferenceCsv, referenceSeries } from './reference';
import {
  alignByCrossCorrelation,
  braceKneeSeries,
  compareSeries,
  interpolateAt,
  pairSeries,
  validateAgainstReference,
  type Series,
} from './validation';

/** Gait-like knee curve sampled every `dt` ms; shiftMs moves it in time. */
function kneeSeries(durationMs: number, dt: number, shiftMs = 0, offsetDeg = 0): Series {
  const t: number[] = [];
  const y: number[] = [];
  for (let ti = 0; ti <= durationMs; ti += dt) {
    const p = (ti + shiftMs) / 1100;
    t.push(ti);
    y.push(30 + 28 * Math.sin(2 * Math.PI * p) + 8 * Math.sin(4 * Math.PI * p + 1) + offsetDeg);
  }
  return { t, y };
}

describe('interpolateAt', () => {
  const s: Series = { t: [0, 10, 20], y: [0, 10, 0] };

  it('interpolates linearly and returns NaN outside', () => {
    expect(interpolateAt(s, 5)).toBe(5);
    expect(interpolateAt(s, 15)).toBe(5);
    expect(interpolateAt(s, 20)).toBe(0);
    expect(interpolateAt(s, -1)).toBeNaN();
    expect(interpolateAt(s, 21)).toBeNaN();
    expect(interpolateAt({ t: [], y: [] }, 0)).toBeNaN();
    expect(interpolateAt({ t: [5, 5], y: [1, 2] }, 5)).toBe(1);
  });
});

describe('compareSeries (plan 6.7)', () => {
  it('a constant 2° offset gives MAE 2.0, RMSE 2.0, max 2.0, bias +2', () => {
    const brace = kneeSeries(5000, 5, 0, 2); // fine sampling: negligible interpolation error
    const ref = kneeSeries(5000, 33);
    const r = compareSeries(brace, ref);
    expect(r.mae).toBeCloseTo(2.0, 1);
    expect(r.rmse).toBeCloseTo(2.0, 1);
    expect(r.maxErr).toBeCloseTo(2.0, 1);
    expect(r.bias).toBeCloseTo(2.0, 1);
    expect(r.r2).toBeCloseTo(1, 3);
    expect(r.n).toBe(ref.t.length);
  });

  it('known errors give the textbook MAE and RMSE', () => {
    const brace: Series = { t: [0, 1, 2, 3], y: [10, 20, 30, 40] };
    const ref: Series = { t: [0, 1, 2, 3], y: [11, 18, 30, 44] }; // errors −1, +2, 0, −4
    const r = compareSeries(brace, ref);
    expect(r.mae).toBeCloseTo(7 / 4);
    expect(r.rmse).toBeCloseTo(Math.sqrt(21 / 4));
    expect(r.maxErr).toBe(4);
    expect(r.bias).toBeCloseTo(-3 / 4);
  });

  it('returns NaNs when nothing overlaps', () => {
    const r = compareSeries({ t: [0, 1], y: [1, 1] }, { t: [10, 11], y: [1, 1] });
    expect(r.n).toBe(0);
    expect(r.mae).toBeNaN();
    expect(r.r2).toBeNaN();
  });

  it('pairs only reference points inside the brace recording', () => {
    expect(pairSeries({ t: [0, 100], y: [0, 10] }, { t: [-10, 50, 150], y: [0, 5, 0] })).toEqual([
      { t: 50, brace: 5, ref: 5, err: 0 },
    ]);
  });
});

describe('alignByCrossCorrelation', () => {
  it('recovers a 240 ms clock offset between brace and video', () => {
    const brace = kneeSeries(8000, 20);
    // Video clock is 240 ms behind: ref(t) = brace(t + 240)
    const ref: Series = { t: kneeSeries(6000, 33).t, y: kneeSeries(6000, 33, 240).y };
    const a = alignByCrossCorrelation(brace, ref);
    expect(a).not.toBeNull();
    expect(a!.offsetMs).toBeGreaterThanOrEqual(235);
    expect(a!.offsetMs).toBeLessThanOrEqual(245);
    expect(a!.correlation).toBeGreaterThan(0.999);

    const v = validateAgainstReference(brace, ref);
    expect(v.mae).toBeLessThan(0.5);
    expect(v.correlation).toBeGreaterThan(0.999);
  });

  it('returns null with too few overlapping points (e.g. 3 goniometer readings)', () => {
    const brace = kneeSeries(3000, 20);
    const ref: Series = { t: [500, 1000, 1500], y: [40, 20, 50] };
    expect(alignByCrossCorrelation(brace, ref)).toBeNull();
    const v = validateAgainstReference(brace, ref);
    expect(v.offsetMs).toBe(0);
    expect(v.correlation).toBeNull();
    expect(v.n).toBe(3);
  });
});

describe('wide searches and paused recordings', () => {
  /** A walk that is not perfectly periodic, like a real one. */
  const { samples } = simulate({ pattern: 'mixed', seed: 21 }, 40);
  const brace = braceKneeSeries(samples);
  const cut = (from: number, to: number, addDeg = 0): Series => {
    const t: number[] = [];
    const y: number[] = [];
    for (let ti = from; ti <= to; ti += 1000 / 30) {
      t.push(ti - from);
      y.push(interpolateAt(brace, ti) + addDeg);
    }
    return { t, y };
  };

  it('finds a video that starts 12 s into the recording, and keeps a 2° bias', () => {
    const ref = cut(12_000, 30_000, -2);
    const v = validateAgainstReference(brace, ref, { maxLagMs: 30_000 });
    expect(Math.abs(v.offsetMs - 12_000)).toBeLessThanOrEqual(2);
    expect(v.n).toBe(ref.t.length);
    expect(v.mae).toBeCloseTo(2, 1);
    expect(v.bias).toBeCloseTo(2, 1);
  });

  it('never settles on a sliver of overlap', () => {
    const ref = cut(10_000, 30_000);
    const a = alignByCrossCorrelation(brace, ref, { maxLagMs: 60_000 })!;
    expect(Math.abs(a.offsetMs - 10_000)).toBeLessThanOrEqual(2);
    // Only lags with a tiny overlap are in reach here: no answer beats a wrong one.
    const late: Series = { t: Array.from(ref.t, (t) => t + 45_000), y: ref.y };
    expect(alignByCrossCorrelation(brace, late, { maxLagMs: 6000 })).toBeNull();
  });

  it('aligns a video much longer than the recording', () => {
    const short = braceKneeSeries(samples.slice(500, 900)); // 8 s, from 10 s
    const a = alignByCrossCorrelation(short, cut(0, 39_000), { maxLagMs: 30_000 })!;
    expect(Math.abs(a.offsetMs + 10_000)).toBeLessThanOrEqual(2);
  });

  it('does not invent brace angles during a pause', () => {
    const paused = braceKneeSeries([...samples.slice(0, 100), ...samples.slice(200, 300)]);
    const ref: Series = { t: [1000, 3000, 5000], y: [0, 0, 0] };
    expect(pairSeries(paused, ref).map((p) => p.t)).toEqual([1000, 5000]);
  });

  it('starts at zero and drops samples that go back in time', () => {
    const [a, b, c] = samples;
    const s = braceKneeSeries([a!, c!, b!]);
    expect(Array.from(s.t)).toEqual([0, c!.t - a!.t]);
    expect(braceKneeSeries([]).t).toHaveLength(0);
  });

  it('a reference 2° low, made from the same recording gives MAE 2.0', () => {
    const csv = ['t_ms,knee_deg', ...samples.map((s) => `${s.t},${s.knee - 2}`)].join('\n');
    const r = parseReferenceCsv(csv);
    if (!r.ok) throw new Error(r.error);
    const v = validateAgainstReference(brace, referenceSeries(r.points, { fromZero: true }));
    expect(v.offsetMs).toBe(0);
    expect(v.mae).toBeCloseTo(2, 6);
    expect(v.rmse).toBeCloseTo(2, 6);
    expect(v.maxErr).toBeCloseTo(2, 6);
    expect(v.n).toBe(samples.length);
  });
});
