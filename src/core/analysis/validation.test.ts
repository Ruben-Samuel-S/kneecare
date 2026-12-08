import {
  alignByCrossCorrelation,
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
