import { simulate, splitStrides } from '@/test/gaitHelpers';
import { detectGaitEvents } from './gaitEvents';
import { computeStrideMetrics, segmentStrides } from './strides';

describe('computeStrideMetrics (plan 6.4)', () => {
  // 1.2 s stride at 50 Hz: stance dips to −3°, swing bump to 60° after toe-off at 60%.
  const tStart = 1000;
  const tEnd = 2200;
  const t: number[] = [];
  const knee: number[] = [];
  for (let ti = tStart; ti <= tEnd; ti += 20) {
    const p = (ti - tStart) / (tEnd - tStart);
    t.push(ti);
    knee.push(
      p < 0.6
        ? 5 - 8 * Math.sin(Math.PI * (p / 0.6))
        : 5 + 55 * Math.sin(Math.PI * ((p - 0.6) / 0.4)),
    );
  }

  it('measures stride time, cadence, peaks, ROM and stance/swing split', () => {
    const m = computeStrideMetrics(3, t, knee, tStart, tEnd, 1720);
    expect(m.idx).toBe(3);
    expect(m.strideTimeS).toBeCloseTo(1.2);
    expect(m.cadence).toBeCloseTo(100); // 120 / 1.2
    expect(m.peakSwingDeg).toBeCloseTo(60, 0);
    expect(m.minStanceDeg).toBeCloseTo(-3, 0);
    expect(m.romDeg).toBeCloseTo(63, 0);
    expect(m.stancePct).toBeCloseTo(60);
    expect(m.swingPct).toBeCloseTo(40);
    expect(m.valid).toBe(true);
    expect(m.faults).toEqual([]);
  });

  it('without a toe-off, uses a 60/40 split and reports no stance %', () => {
    const m = computeStrideMetrics(0, t, knee, tStart, tEnd, null);
    expect(m.stancePct).toBeNull();
    expect(m.swingPct).toBeNull();
    expect(m.peakSwingDeg).toBeCloseTo(60, 0);
    expect(computeStrideMetrics(0, t, knee, tStart, tEnd, 5000).toeOffT).toBeNull();
  });

  it('marks implausible strides invalid', () => {
    expect(computeStrideMetrics(0, t, knee, tStart, tStart + 3000, null).valid).toBe(false);
    expect(computeStrideMetrics(0, t, knee, tStart, tStart + 300, null).valid).toBe(false);
    const empty = computeStrideMetrics(0, [], [], 0, 1000, null);
    expect(empty.valid).toBe(false);
    expect(empty.peakSwingDeg).toBeNaN();
  });
});

describe('segmentStrides', () => {
  it('matches strides cut on the true heel strikes', () => {
    const { samples } = simulate({ pattern: 'normal', seed: 9 }, 40);
    const detected = segmentStrides(samples, detectGaitEvents(samples));
    const truth = splitStrides(samples);
    expect(detected.length).toBeGreaterThanOrEqual(truth.length - 1);
    let matched = 0;
    for (const d of detected) {
      const tr = truth.find((x) => Math.abs(samples[x.start]!.t - d.tStart) <= 40);
      if (!tr) continue;
      matched++;
      expect(Math.abs(d.peakSwingDeg - tr.peakSwing)).toBeLessThan(2);
      expect(Math.abs(d.cadence - tr.cadence)).toBeLessThan(4);
    }
    expect(matched).toBeGreaterThanOrEqual(truth.length - 1);
    expect(detected.every((d) => d.valid)).toBe(true);
    const meanStance = detected.reduce((s, d) => s + (d.stancePct ?? 0), 0) / detected.length;
    expect(meanStance).toBeGreaterThan(57);
    expect(meanStance).toBeLessThan(63);
  });
});
