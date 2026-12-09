import { FLAG } from '@/core/protocol';
import { simulate } from '@/test/gaitHelpers';
import { BEND_TARGET_DEG, bendCheck, sensorCheck, stillness, zeroCheck } from './calibration';

const col = <K extends 'thigh' | 'shank' | 'knee' | 'gyro' | 'flags'>(
  samples: { [k in K]: number }[],
  k: K,
) => samples.map((s) => s[k]);

describe('sensorCheck', () => {
  it('ticks both IMUs while walking (synthetic gait)', () => {
    const { samples } = simulate({ seed: 2 }, 3);
    const r = sensorCheck(col(samples, 'thigh'), col(samples, 'shank'), col(samples, 'flags'));
    expect(r.ok).toBe(true);
    expect(r.thigh.rangeDeg).toBeGreaterThan(20);
    expect(r.shank.rangeDeg).toBeGreaterThan(20);
  });

  it('no tick while standing still', () => {
    const { samples } = simulate({ seed: 2, activity: 'standing' }, 3);
    const r = sensorCheck(col(samples, 'thigh'), col(samples, 'shank'), col(samples, 'flags'));
    expect(r.ok).toBe(false);
    expect(r.thigh.ok).toBe(false);
  });

  it('flags an IMU error even when the angle moves', () => {
    const moving = [0, 10, 20, 30];
    const flags = [0, FLAG.SHANK_IMU_ERROR, 0, 0];
    const r = sensorCheck(moving, moving, flags);
    expect(r.thigh).toMatchObject({ ok: true, error: false, rangeDeg: 30 });
    expect(r.shank).toMatchObject({ ok: false, error: true });
    expect(r.ok).toBe(false);
    expect(sensorCheck([], [], []).ok).toBe(false);
  });

  it('only looks at the first n values', () => {
    expect(sensorCheck([0, 1, 50], [0, 1, 50], [0, 0, 0], 2).ok).toBe(false);
  });
});

describe('stillness and zeroCheck', () => {
  it('standing is still, walking is not', () => {
    const standing = simulate({ seed: 4, activity: 'standing' }, 3).samples;
    const walking = simulate({ seed: 4 }, 3).samples;
    expect(stillness(col(standing, 'gyro')).still).toBe(true);
    expect(stillness(col(walking, 'gyro')).still).toBe(false);
    expect(stillness([10, -40, 5]).peakDps).toBe(40);
    expect(stillness([]).still).toBe(true);
  });

  it('accepts a standing knee within ±3° of zero', () => {
    expect(zeroCheck([0.5, -0.5, 1])).toMatchObject({ ok: true });
    expect(zeroCheck([0.5, -0.5, 1]).meanDeg).toBeCloseTo(1 / 3);
    expect(zeroCheck([4, 4.5])).toMatchObject({ ok: false, meanDeg: 4.25 });
    expect(zeroCheck([]).ok).toBe(false);
  });
});

describe('bendCheck', () => {
  it('passes a smooth slow bend past 60° (synthetic bending)', () => {
    const { samples } = simulate({ seed: 6, activity: 'bending' }, 4);
    const r = bendCheck(col(samples, 'knee'));
    expect(r.state).toBe('pass');
    expect(r.peakDeg).toBeGreaterThan(BEND_TARGET_DEG);
    expect(r.maxJumpDeg).toBeLessThan(5);
  });

  it('waits below the target and fails on a jump', () => {
    expect(bendCheck([0, 10, 20, 30]).state).toBe('waiting');
    expect(bendCheck([0, 10, 30, 70])).toMatchObject({ state: 'fail', maxJumpDeg: 40 });
    expect(bendCheck([]).state).toBe('waiting');
  });
});
