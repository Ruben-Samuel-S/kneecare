import { DEFAULT_TARGETS } from '@/core/protocol';
import {
  FAULT_LABEL,
  HyperextensionDetector,
  faultMessage,
  isStiffKnee,
  stiffKneeFault,
} from './faults';
import { computeStrideMetrics } from './strides';

const limits = { minStrideS: 0.5, maxStrideS: 2.5, minSamples: 1 };
const stride = (peak: number, valid = true) =>
  computeStrideMetrics(2, [0, 700, 1000], [5, peak, 5], 0, valid ? 1100 : 4000, null, limits);

describe('stiff-knee rule (plan 6.5)', () => {
  it('fires when peak swing flexion is below the target, at the closing heel strike', () => {
    const s = stride(31);
    expect(isStiffKnee(s, DEFAULT_TARGETS)).toBe(true);
    expect(stiffKneeFault(s, DEFAULT_TARGETS)).toEqual({
      type: 'stiff-knee',
      t: 1100,
      valueDeg: 31,
      limitDeg: 40,
      strideIdx: 2,
    });
  });

  it('does not fire at or above the target, or for invalid strides', () => {
    expect(stiffKneeFault(stride(40), DEFAULT_TARGETS)).toBeNull();
    expect(stiffKneeFault(stride(61), DEFAULT_TARGETS)).toBeNull();
    expect(stiffKneeFault(stride(20, false), DEFAULT_TARGETS)).toBeNull();
  });
});

describe('hyperextension rule (plan 6.5)', () => {
  /** Feed knee values at 50 Hz; returns the times faults fired. */
  function run(d: HyperextensionDetector, knees: number[], inStance = true): number[] {
    return knees.flatMap((k, i) => {
      const f = d.push(i * 20, k, inStance);
      return f ? [f.t] : [];
    });
  }

  it('needs the knee below the limit for 40 ms', () => {
    expect(run(new HyperextensionDetector(0), [2, -1, -1, 2])).toEqual([]); // 20 ms
    expect(run(new HyperextensionDetector(0), [2, -1, -1, -1, 2])).toEqual([60]); // 40 ms
  });

  it('fires once per episode and re-arms only 2° above the limit (hysteresis)', () => {
    // below → +1° (inside the hysteresis band) → below again: no second fault
    expect(run(new HyperextensionDetector(0), [-3, -3, -3, -3, 1, 1, -3, -3, -3, -3])).toEqual([
      40,
    ]);
    // below → +3° (re-arms) → below again: a second fault
    expect(run(new HyperextensionDetector(0), [-3, -3, -3, 3, -3, -3, -3])).toEqual([40, 120]);
  });

  it('only counts during stance', () => {
    expect(run(new HyperextensionDetector(0), [-5, -5, -5, -5, -5], false)).toEqual([]);
  });

  it('respects a changed limit and reports the value', () => {
    const d = new HyperextensionDetector(0);
    d.setLimit(-5);
    expect(run(d, [-3, -3, -3, -3])).toEqual([]);
    const f = [-7, -7, -7].map((k, i) => d.push(i * 20, k, true)).find(Boolean);
    expect(f).toMatchObject({
      type: 'hyperextension',
      valueDeg: -7,
      limitDeg: -5,
      strideIdx: null,
    });
    d.reset();
    expect(d.push(0, -7, true)).toBeNull();
  });
});

describe('fault messages', () => {
  it('matches the alert wording in plan 3.4', () => {
    expect(
      faultMessage({ type: 'stiff-knee', t: 0, valueDeg: 31.4, limitDeg: 40, strideIdx: 0 }),
    ).toBe('Stiff knee: peak 31° < target 40°');
    expect(
      faultMessage({ type: 'hyperextension', t: 0, valueDeg: -7.2, limitDeg: 0, strideIdx: 0 }),
    ).toBe('Hyperextension: knee -7° < limit 0°');
    expect(FAULT_LABEL['stiff-knee']).toBe('Stiff knee');
  });
});
