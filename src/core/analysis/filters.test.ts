import {
  ComplementaryFilter,
  LowPass,
  accelTiltDeg,
  complementaryFilter,
  complementaryStep,
  kneeAngle,
  standingZeroOffset,
} from './filters';

describe('complementary filter (plan 6.1)', () => {
  it('implements angle = α(angle + gyro·dt) + (1 − α)·accAngle', () => {
    expect(complementaryStep(10, 100, 20, 0.01, 0.98)).toBeCloseTo(0.98 * 11 + 0.02 * 20);
  });

  it('starts from the accelerometer angle', () => {
    const f = new ComplementaryFilter();
    expect(f.value).toBeNull();
    expect(f.update(500, 12, 0.01)).toBe(12);
    f.reset();
    expect(f.value).toBeNull();
  });

  it('removes gyro bias drift (settles near the accelerometer angle)', () => {
    const n = 3000; // 30 s at 100 Hz
    const gyro = new Float64Array(n).fill(2); // 2 °/s bias while the leg is still
    const acc = new Float64Array(n).fill(5);
    const out = complementaryFilter(gyro, acc, 0.01);
    // Pure integration would drift by 60°; the filter settles at 5 + α·bias·dt/(1−α) ≈ 5.98°.
    expect(out[n - 1]).toBeCloseTo(5 + (0.98 * 2 * 0.01) / 0.02, 1);
  });

  it('follows fast motion through the gyro despite a noisy accelerometer', () => {
    const dt = 0.01;
    const f = new ComplementaryFilter(0.98);
    let seed = 1;
    const noise = () => ((seed = (seed * 16807) % 2147483647) / 2147483647 - 0.5) * 10;
    let maxErr = 0;
    const w = 2 * Math.PI; // 1 Hz swing, ±30°
    for (let i = 0; i < 500; i++) {
      const truth = 30 * Math.sin(w * i * dt);
      const rate = 30 * w * Math.cos(w * i * dt); // deg/s
      const est = f.update(rate, truth + noise(), dt);
      if (i > 100) maxErr = Math.max(maxErr, Math.abs(est - truth));
    }
    expect(maxErr).toBeLessThan(3);
  });

  it('rejects alpha outside [0, 1]', () => {
    expect(() => new ComplementaryFilter(1.2)).toThrow(RangeError);
  });

  it('accelerometer tilt', () => {
    expect(accelTiltDeg(0, 1)).toBeCloseTo(0);
    expect(accelTiltDeg(1, 1)).toBeCloseTo(45);
    expect(accelTiltDeg(-1, 0)).toBeCloseTo(-90);
  });
});

describe('knee angle (plan 6.2)', () => {
  it('knee = thigh − shank − zero', () => {
    expect(kneeAngle(20, -40)).toBe(60);
    expect(kneeAngle(20, -40, 4)).toBe(56);
  });

  it('standing zero is the mean of thigh − shank', () => {
    expect(standingZeroOffset([5, 6, 7], [1, 2, 3])).toBe(4);
    expect(standingZeroOffset([], [])).toBeNaN();
  });
});

describe('LowPass', () => {
  it('smooths a step: about 63% after one time constant', () => {
    const lp = new LowPass(1, 100); // τ ≈ 0.159 s ≈ 16 samples
    lp.update(0);
    let y = 0;
    for (let i = 0; i < 16; i++) y = lp.update(1);
    expect(y).toBeGreaterThan(0.55);
    expect(y).toBeLessThan(0.7);
    lp.reset();
    expect(lp.update(3)).toBe(3);
    expect(() => new LowPass(0, 100)).toThrow(RangeError);
  });
});
