import { mean, meanOrNull, median, pearson, sampleSd } from './stats';

describe('stats', () => {
  it('mean, sample SD and median', () => {
    expect(mean([1, 2, 3, 4])).toBe(2.5);
    expect(sampleSd([2, 4, 4, 4, 5, 5, 7, 9])).toBeCloseTo(2.138, 3);
    expect(sampleSd([5])).toBe(0);
    expect(median([3, 1, 2])).toBe(2);
    expect(median([4, 1, 3, 2])).toBe(2.5);
  });

  it('handles empty input', () => {
    expect(mean([])).toBeNaN();
    expect(sampleSd([])).toBeNaN();
    expect(median([])).toBeNaN();
    expect(meanOrNull([])).toBeNull();
    expect(meanOrNull([NaN, 2, 4])).toBe(3);
  });

  it('pearson correlation', () => {
    expect(pearson([1, 2, 3], [2, 4, 6])).toBeCloseTo(1);
    expect(pearson([1, 2, 3], [3, 2, 1])).toBeCloseTo(-1);
    expect(pearson([1, 1, 1], [1, 2, 3])).toBeNaN();
    expect(pearson([1], [1])).toBeNaN();
  });
});
