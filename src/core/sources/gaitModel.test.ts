import { CUE_MODE, DEFAULT_TARGETS, EVENT, FLAG, PHASE, type Sample } from '@/core/protocol';
import { splitStrides } from '@/test/gaitHelpers';
import {
  GaitSimulator,
  MIXED_SEQUENCE,
  PeriodicCurve,
  STRIDE_PROFILES,
  type GaitSimulatorOptions,
} from './gaitModel';

function run(opts: GaitSimulatorOptions, seconds: number): Sample[] {
  const sim = new GaitSimulator({ calibrated: true, ...opts });
  const n = Math.round(seconds * sim.rateHz);
  return Array.from({ length: n }, () => sim.next());
}

describe('PeriodicCurve', () => {
  const curve = new PeriodicCurve([
    [0, 0],
    [0.25, 10],
    [0.5, 0],
    [0.75, -10],
  ]);

  it('passes through its keyframes', () => {
    expect(curve.value(0)).toBeCloseTo(0);
    expect(curve.value(0.25)).toBeCloseTo(10);
    expect(curve.value(0.75)).toBeCloseTo(-10);
  });

  it('is periodic and continuous across 1 → 0', () => {
    expect(curve.value(0.9999)).toBeCloseTo(curve.value(0), 2);
    expect(curve.value(1.25)).toBeCloseTo(curve.value(0.25));
  });

  it('slope matches the numerical derivative', () => {
    for (const p of [0.1, 0.33, 0.6, 0.95]) {
      const h = 1e-5;
      const numeric = (curve.value(p + h) - curve.value(p - h)) / (2 * h);
      expect(curve.slope(p)).toBeCloseTo(numeric, 3);
    }
  });

  it('needs at least 3 keyframes', () => {
    expect(
      () =>
        new PeriodicCurve([
          [0, 1],
          [0.5, 2],
        ]),
    ).toThrow(RangeError);
  });

  it('stride profiles are smooth: knee curve continuous at heel strike', () => {
    for (const prof of Object.values(STRIDE_PROFILES)) {
      expect(prof.knee.value(0.99999)).toBeCloseTo(prof.knee.value(0), 2);
    }
  });
});

describe('GaitSimulator patterns (strides split on heel-strike events)', () => {
  it('normal: peak swing ~60°, no hyperextension, cadence 80–110, no cues', () => {
    const samples = run({ pattern: 'normal' }, 60);
    const strides = splitStrides(samples);
    expect(strides.length).toBeGreaterThanOrEqual(40);
    for (const s of strides) {
      expect(s.peakSwing).toBeGreaterThan(52);
      expect(s.peakSwing).toBeLessThan(70);
      expect(s.minStance).toBeGreaterThan(0);
      expect(s.cadence).toBeGreaterThan(80);
      expect(s.cadence).toBeLessThan(110);
      expect(s.toeOffs).toBe(1);
      expect(s.stiffCues + s.hyperCues).toBe(0);
    }
  });

  it('stiff-knee: peak swing below the 40° target, stiff-knee cue on every heel strike', () => {
    const strides = splitStrides(run({ pattern: 'stiff-knee' }, 60));
    expect(strides.length).toBeGreaterThanOrEqual(35);
    for (const s of strides) {
      expect(s.peakSwing).toBeGreaterThan(24);
      expect(s.peakSwing).toBeLessThan(38);
      expect(s.cadence).toBeLessThan(95);
      expect(s.stiffCues).toBe(1);
      expect(s.hyperCues).toBe(0);
    }
  });

  it('hyperextension: knee below −4° in stance, one hyperextension cue per stride', () => {
    const strides = splitStrides(run({ pattern: 'hyperextension' }, 60));
    expect(strides.length).toBeGreaterThanOrEqual(35);
    for (const s of strides) {
      expect(s.minStance).toBeLessThan(-4);
      expect(s.peakSwing).toBeGreaterThan(50);
      expect(s.hyperCues).toBe(1);
      expect(s.stiffCues).toBe(0);
    }
  });

  it('mixed: cycles normal → stiff → normal → hyperextension strides', () => {
    const strides = splitStrides(run({ pattern: 'mixed' }, 90));
    const stiff = strides.filter((s) => s.peakSwing < 40);
    const hyper = strides.filter((s) => s.minStance < -4);
    const normal = strides.filter((s) => s.peakSwing > 50 && s.minStance > 0);
    expect(stiff.length).toBeGreaterThanOrEqual(8);
    expect(hyper.length).toBeGreaterThanOrEqual(8);
    expect(normal.length).toBeGreaterThanOrEqual(15);
    expect(MIXED_SEQUENCE).toHaveLength(20);
  });

  it('shank gyro has its positive peak in swing, above 120 °/s (detectable, plan 6.3)', () => {
    for (const pattern of ['normal', 'stiff-knee', 'hyperextension'] as const) {
      for (const s of splitStrides(run({ pattern }, 30))) {
        expect(s.maxGyroPhase).toBe(PHASE.SWING);
        expect(s.maxGyro).toBeGreaterThan(120);
      }
    }
  });

  it('swing is about 38–40% of the gait cycle', () => {
    const samples = run({ pattern: 'normal', noise: false }, 30);
    const walking = samples.slice(100);
    const swing = walking.filter((s) => s.phase === PHASE.SWING).length / walking.length;
    expect(swing).toBeGreaterThan(0.36);
    expect(swing).toBeLessThan(0.42);
  });
});

describe('GaitSimulator device behaviour', () => {
  it('is deterministic for a given seed', () => {
    expect(run({ seed: 7 }, 2)).toEqual(run({ seed: 7 }, 2));
    expect(run({ seed: 7 }, 2)).not.toEqual(run({ seed: 8 }, 2));
  });

  it('advances time by 1000/rate ms and seq by 1, wrapping at 65535', () => {
    const sim = new GaitSimulator({ startSeq: 65534, bootMs: 1000 });
    const a = sim.next();
    const b = sim.next();
    expect([a.seq, b.seq]).toEqual([65535, 0]);
    expect(b.t - a.t).toBe(20);
    sim.setRate(100);
    expect(sim.next().t - b.t).toBe(10);
    sim.setRate(25);
    const c = sim.next();
    expect(sim.next().t - c.t).toBe(40);
  });

  it('standing calibration removes the mounting offset and sets the calibrated flag', () => {
    const sim = new GaitSimulator({ activity: 'standing', mountingOffsetDeg: 4, noise: false });
    const before = sim.next();
    expect(before.knee).toBeCloseTo(4, 0);
    expect(before.flags & FLAG.CALIBRATED).toBe(0);

    sim.startCalibration();
    expect(sim.calibrating).toBe(true);
    for (let i = 0; i < 150; i++) sim.next(); // 3 s at 50 Hz
    expect(sim.calibrating).toBe(false);
    expect(sim.calibrated).toBe(true);

    const after = sim.next();
    expect(Math.abs(after.knee)).toBeLessThan(0.6);
    expect(after.flags & FLAG.CALIBRATED).toBe(FLAG.CALIBRATED);
  });

  it('bending sweeps the knee from 0 to ~90° and back', () => {
    const samples = run({ activity: 'bending', noise: false }, 6);
    const knees = samples.map((s) => s.knee);
    expect(Math.max(...knees)).toBeGreaterThan(85);
    expect(Math.min(...knees)).toBeLessThan(1);
    expect(samples.every((s) => s.phase === PHASE.UNKNOWN)).toBe(true);
  });

  it('cues are not fired when cue mode is off, but the cue flag follows the mode', () => {
    const samples = run(
      { pattern: 'stiff-knee', targets: { ...DEFAULT_TARGETS, cueMode: CUE_MODE.OFF } },
      20,
    );
    expect(samples.some((s) => s.events & EVENT.STIFF_KNEE_CUE)).toBe(false);
    expect(samples.every((s) => (s.flags & FLAG.CUE_ENABLED) === 0)).toBe(true);
  });

  it('a lower swing target stops stiff-knee cues', () => {
    const samples = run(
      { pattern: 'stiff-knee', targets: { ...DEFAULT_TARGETS, swingMinDeg: 20 } },
      20,
    );
    expect(samples.some((s) => s.events & EVENT.STIFF_KNEE_CUE)).toBe(false);
  });

  it('FSR fitted: flag set, heel loads after heel strike, forefoot before toe-off', () => {
    const samples = run({ fsrFitted: true, noise: false }, 10);
    expect(samples.every((s) => s.flags & FLAG.FSR_FITTED)).toBe(true);
    const strides = splitStrides(samples);
    const s = strides[2]!;
    const seg = samples.slice(s.start, s.end);
    expect(seg[5]!.fsrHeel).toBeGreaterThan(100);
    expect(seg.find((x) => x.phase === PHASE.SWING)!.fsrHeel).toBe(0);
    expect(Math.max(...seg.map((x) => x.fsrFore))).toBeGreaterThan(150);
  });

  it('pattern changes apply from the next stride; tracks strides and kind', () => {
    const sim = new GaitSimulator({ pattern: 'normal' });
    sim.setPattern('stiff-knee');
    expect(sim.currentStrideKind).toBe('normal');
    for (let i = 0; i < 100; i++) sim.next();
    expect(sim.currentStrideKind).toBe('stiff-knee');
    expect(sim.strides).toBeGreaterThanOrEqual(1);
    expect(sim.pattern).toBe('stiff-knee');
  });

  it('switching activity resets to mid-stance walking', () => {
    const sim = new GaitSimulator({ activity: 'standing' });
    sim.setActivity('standing'); // no-op
    expect(sim.activity).toBe('standing');
    expect(sim.next().phase).toBe(PHASE.UNKNOWN);
    sim.setActivity('walking');
    expect(sim.next().phase).toBe(PHASE.STANCE);
  });

  it('battery drains 1% every 2 minutes', () => {
    const sim = new GaitSimulator({ battery: 50 });
    for (let i = 0; i < 50 * 121; i++) sim.next();
    expect(sim.battery).toBe(49);
  });

  it('exposes targets as a copy', () => {
    const sim = new GaitSimulator();
    const t = sim.targets;
    t.swingMinDeg = 99;
    expect(sim.targets.swingMinDeg).toBe(DEFAULT_TARGETS.swingMinDeg);
  });
});
