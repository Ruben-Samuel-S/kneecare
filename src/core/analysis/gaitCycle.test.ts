import { GAIT_CYCLE_POINTS, gaitCycleStats, resampleStride } from './gaitCycle';

describe('resampleStride (plan 6.6)', () => {
  it('resamples to 101 points from 0 to 100% of the cycle', () => {
    const out = resampleStride([0, 250, 500, 750, 1000], [0, 25, 50, 75, 100], 0, 1000);
    expect(out).toHaveLength(GAIT_CYCLE_POINTS);
    expect(out[0]).toBe(0);
    expect(out[33]).toBeCloseTo(33);
    expect(out[50]).toBeCloseTo(50);
    expect(out[100]).toBeCloseTo(100);
  });

  it('holds the end values outside the samples', () => {
    expect(Array.from(resampleStride([100, 200], [1, 2], 0, 300, 4))).toEqual([1, 1, 2, 2]);
  });

  it('returns NaNs for no samples or a zero-length stride', () => {
    expect(resampleStride([], [], 0, 10)[0]).toBeNaN();
    expect(resampleStride([0], [1], 5, 5)[0]).toBeNaN();
  });
});

describe('gaitCycleStats', () => {
  it('computes mean and sample SD per point', () => {
    const s = gaitCycleStats(
      [
        [1, 2],
        [3, 4],
        [5, 6],
      ],
      2,
    );
    expect(Array.from(s.mean)).toEqual([3, 4]);
    expect(s.sd[0]).toBeCloseTo(2);
    expect(s.n).toBe(3);
  });

  it('single curve → SD 0; no curves → NaN', () => {
    expect(Array.from(gaitCycleStats([[7, 8]], 2).sd)).toEqual([0, 0]);
    const empty = gaitCycleStats([]);
    expect(empty.n).toBe(0);
    expect(empty.mean[0]).toBeNaN();
  });
});
