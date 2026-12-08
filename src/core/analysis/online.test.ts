import { DEFAULT_TARGETS, PHASE } from '@/core/protocol';
import { simulate } from '@/test/gaitHelpers';
import { OnlineGaitAnalyzer, analyzeSamples } from './online';

const opts = { targets: DEFAULT_TARGETS };

describe('analyzeSamples: telling the patterns apart', () => {
  it('normal gait: no faults, peak swing ~60°, cadence ~96, stance ~60%', () => {
    const { samples } = simulate({ pattern: 'normal', seed: 11 }, 60);
    const a = analyzeSamples(samples, opts);
    expect(a.summary.strideCount).toBeGreaterThanOrEqual(45);
    expect(a.faults).toEqual([]);
    expect(a.summary.faultRatePct).toBe(0);
    expect(a.summary.meanPeakSwingDeg!).toBeGreaterThan(55);
    expect(a.summary.meanPeakSwingDeg!).toBeLessThan(66);
    expect(a.summary.meanCadence!).toBeGreaterThan(90);
    expect(a.summary.meanCadence!).toBeLessThan(102);
    expect(a.summary.meanStancePct!).toBeGreaterThan(57);
    expect(a.summary.meanStancePct!).toBeLessThan(63);
  });

  it('stiff-knee gait: nearly every stride flagged stiff, no hyperextension', () => {
    const { samples } = simulate({ pattern: 'stiff-knee', seed: 12 }, 60);
    const a = analyzeSamples(samples, opts);
    const valid = a.strides.filter((s) => s.valid);
    expect(valid.length).toBeGreaterThanOrEqual(38);
    const stiff = valid.filter((s) => s.faults.includes('stiff-knee'));
    expect(stiff.length / valid.length).toBeGreaterThanOrEqual(0.95);
    expect(a.summary.hyperextensionCount).toBe(0);
    expect(a.summary.meanPeakSwingDeg!).toBeLessThan(38);
  });

  it('hyperextension gait: one hyperextension fault per stride, no stiff knee', () => {
    const { samples } = simulate({ pattern: 'hyperextension', seed: 13 }, 60);
    const a = analyzeSamples(samples, opts);
    const valid = a.strides.filter((s) => s.valid);
    const hyper = valid.filter((s) => s.faults.includes('hyperextension'));
    expect(hyper.length / valid.length).toBeGreaterThanOrEqual(0.95);
    expect(a.summary.stiffKneeCount).toBe(0);
    expect(a.summary.meanMinStanceDeg!).toBeLessThan(-4);
    // Hysteresis: each episode fires once, so faults ≈ strides.
    expect(a.summary.hyperextensionCount).toBeLessThanOrEqual(valid.length + 1);
  });

  it('mixed gait: each stride classified as the simulator generated it (≥ 95%)', () => {
    const { samples, kinds } = simulate({ pattern: 'mixed', seed: 14 }, 120);
    const a = analyzeSamples(samples, opts);
    const kindAt = (t: number) => kinds[samples.findIndex((s) => s.t >= t)];
    const valid = a.strides.filter((s) => s.valid);
    let agree = 0;
    for (const s of valid) {
      const predicted = s.faults.includes('stiff-knee')
        ? 'stiff-knee'
        : s.faults.includes('hyperextension')
          ? 'hyperextension'
          : 'normal';
      if (predicted === kindAt((s.tStart + s.tEnd) / 2)) agree++;
    }
    expect(valid.length).toBeGreaterThan(80);
    expect(agree / valid.length).toBeGreaterThanOrEqual(0.95);
  });

  it('works without packet phases (CSV / Serial logs): stance is derived from events', () => {
    const { samples } = simulate({ pattern: 'hyperextension', seed: 15 }, 40);
    const stripped = samples.map((s) => ({ ...s, phase: PHASE.UNKNOWN, events: 0 }));
    const valid = analyzeSamples(stripped, opts).strides.filter((s) => s.valid);
    const flagged = valid.filter((s) => s.faults.includes('hyperextension'));
    expect(flagged.length / valid.length).toBeGreaterThanOrEqual(0.9);
  });

  it('does not flag a straight knee while standing still', () => {
    const { samples } = simulate({ activity: 'standing', seed: 16 }, 20);
    const locked = samples.map((s) => ({ ...s, knee: s.knee - 3 })); // −3° but not walking
    expect(analyzeSamples(locked, opts).faults).toEqual([]);
  });

  it('builds a gait-cycle curve: 101 points with the peak in swing (~72%)', () => {
    const { samples } = simulate({ pattern: 'normal', seed: 17 }, 40);
    const { gaitCycle } = analyzeSamples(samples, opts);
    expect(gaitCycle.n).toBeGreaterThan(25);
    expect(gaitCycle.mean).toHaveLength(101);
    const peakAt = gaitCycle.mean.indexOf(Math.max(...gaitCycle.mean));
    expect(peakAt).toBeGreaterThanOrEqual(68);
    expect(peakAt).toBeLessThanOrEqual(78);
    expect(Math.max(...gaitCycle.sd)).toBeLessThan(8);
  });
});

describe('OnlineGaitAnalyzer live use', () => {
  it('streams updates and running KPIs', () => {
    const { samples } = simulate({ pattern: 'normal', seed: 21 }, 15);
    const a = new OnlineGaitAnalyzer(opts);
    let strideUpdates = 0;
    for (const s of samples) strideUpdates += a.push(s).strides.length;
    expect(strideUpdates).toBe(a.strides.length);
    const k = a.kpis;
    expect(k.strides).toBeGreaterThan(9);
    expect(k.cadence!).toBeGreaterThan(88);
    expect(k.lastPeakSwingDeg!).toBeGreaterThan(50);
    expect(k.romDeg!).toBeGreaterThan(50);
    expect(k.stiffKneeCount).toBe(0);
    expect(k.faultRatePct).toBe(0);
    expect(a.events.length).toBeGreaterThan(30);
  });

  it('new targets apply from then on', () => {
    const { samples } = simulate({ pattern: 'normal', seed: 22 }, 20);
    const a = new OnlineGaitAnalyzer(opts);
    a.pushMany(samples.slice(0, 500));
    expect(a.faults).toEqual([]);
    a.setTargets({ ...DEFAULT_TARGETS, swingMinDeg: 70 });
    const u = a.pushMany(samples.slice(500));
    expect(u.faults.length).toBeGreaterThan(3);
    expect(u.faults.every((f) => f.type === 'stiff-knee' && f.limitDeg === 70)).toBe(true);
  });

  it('an empty analyzer reports empty KPIs and summary', () => {
    const a = new OnlineGaitAnalyzer(opts);
    expect(a.kpis).toEqual({
      strides: 0,
      cadence: null,
      lastPeakSwingDeg: null,
      romDeg: null,
      stiffKneeCount: 0,
      hyperextensionCount: 0,
      faultRatePct: null,
    });
    const r = a.analysis();
    expect(r.summary.durationS).toBe(0);
    expect(r.summary.meanCadence).toBeNull();
    expect(r.gaitCycle.n).toBe(0);
  });

  it('a pause longer than the buffer does not produce a bogus stride', () => {
    const walk1 = simulate({ pattern: 'normal', seed: 23 }, 10).samples;
    const later = walk1.at(-1)!.t + 10_000; // 10 s gap (> 8 s buffer)
    const walk2 = simulate({ pattern: 'normal', seed: 24, bootMs: later }, 10).samples;
    const a = analyzeSamples([...walk1, ...walk2], opts);
    expect(a.strides.length).toBeGreaterThan(10);
    expect(a.strides.every((s) => s.strideTimeS < 2.5)).toBe(true);
  });
});
