import { EVENT, type Sample } from '@/core/protocol';
import { simulate } from '@/test/gaitHelpers';
import { GaitEventDetector, detectGaitEvents, type GaitEvent } from './gaitEvents';

/** Detected-vs-truth timing, ignoring the last 600 ms (events there are not yet confirmable). */
function score(
  samples: readonly Sample[],
  events: readonly GaitEvent[],
  type: 'heelStrike' | 'toeOff',
  bit: number,
) {
  const end = samples.at(-1)!.t - 600;
  const truth = samples.filter((s) => s.events & bit && s.t < end).map((s) => s.t);
  const det = events.filter((e) => e.type === type).map((e) => e.t);
  const errors = truth.map((t) => Math.min(...det.map((d) => Math.abs(d - t))));
  const extra = det.filter((d) => d < end && Math.min(...truth.map((t) => Math.abs(d - t))) > 150);
  return { truth: truth.length, maxErr: Math.max(...errors), extra: extra.length };
}

describe('gait event detection on simulated gait (plan 6.3)', () => {
  it.each([
    { pattern: 'normal' as const, seed: 1 },
    { pattern: 'stiff-knee' as const, seed: 2 },
    { pattern: 'hyperextension' as const, seed: 3 },
    { pattern: 'mixed' as const, seed: 4 },
  ])('$pattern: heel strike within 40 ms, toe-off within 80 ms', ({ pattern, seed }) => {
    const { samples } = simulate({ pattern, seed }, 90);
    const events = detectGaitEvents(samples);
    const hs = score(samples, events, 'heelStrike', EVENT.HEEL_STRIKE);
    const to = score(samples, events, 'toeOff', EVENT.TOE_OFF);
    expect(hs.truth).toBeGreaterThan(55);
    expect(hs.maxErr).toBeLessThanOrEqual(40);
    expect(hs.extra).toBe(0);
    expect(to.maxErr).toBeLessThanOrEqual(80);
    expect(to.extra).toBe(0);
  });

  it('emits toe-off, mid-swing and heel strike in that order each stride', () => {
    const { samples } = simulate({ pattern: 'normal' }, 20);
    const joined = detectGaitEvents(samples)
      .map((e) => e.type)
      .join(',');
    expect(joined).toMatch(/^(toeOff,midSwing,heelStrike,?)+$/);
  });

  it('FSR fitted: heel strike snaps to heel loading and is marked confirmed', () => {
    const { samples } = simulate({ pattern: 'normal', fsrFitted: true, seed: 5 }, 30);
    const events = detectGaitEvents(samples);
    const hs = events.filter((e) => e.type === 'heelStrike');
    expect(hs.length).toBeGreaterThan(20);
    expect(hs.every((e) => e.fsrConfirmed === true)).toBe(true);
    expect(score(samples, events, 'heelStrike', EVENT.HEEL_STRIKE).maxErr).toBeLessThanOrEqual(20);
  });

  it('FSR fitted but never loaded: heel strike kept, marked unconfirmed', () => {
    const { samples } = simulate({ pattern: 'normal', fsrFitted: true }, 10);
    const silent = samples.map((s) => ({ ...s, fsrHeel: 0 }));
    const hs = detectGaitEvents(silent).filter((e) => e.type === 'heelStrike');
    expect(hs.length).toBeGreaterThan(5);
    expect(hs.every((e) => e.fsrConfirmed === false)).toBe(true);
  });

  it('FSR confirmation can be switched off', () => {
    const { samples } = simulate({ pattern: 'normal', fsrFitted: true }, 10);
    const hs = detectGaitEvents(samples, { fsrConfirm: false }).filter(
      (e) => e.type === 'heelStrike',
    );
    expect(hs.length).toBeGreaterThan(5);
    expect(hs.every((e) => e.fsrConfirmed === undefined)).toBe(true);
  });

  it('finds no events while standing or bending', () => {
    for (const activity of ['standing', 'bending'] as const) {
      expect(detectGaitEvents(simulate({ activity }, 20).samples)).toEqual([]);
    }
  });

  it('still finds every stride with the gyro low-pass on (timing is coarser)', () => {
    // Smoothing blunts the heel-strike impact spike, so heel strike can land later in early
    // stance. The option is for noisy real IMUs where finding every stride matters most.
    const { samples } = simulate({ pattern: 'normal', seed: 6 }, 30);
    const events = detectGaitEvents(samples, { gyroLowPassHz: 12, sampleRateHz: 50 });
    const hs = score(samples, events, 'heelStrike', EVENT.HEEL_STRIKE);
    expect(hs.extra).toBe(0);
    expect(hs.maxErr).toBeLessThanOrEqual(150);
  });

  it('works at 100 Hz', () => {
    const { samples } = simulate({ pattern: 'stiff-knee', rateHz: 100 }, 30);
    const events = detectGaitEvents(samples);
    expect(score(samples, events, 'heelStrike', EVENT.HEEL_STRIKE).maxErr).toBeLessThanOrEqual(20);
  });
});

describe('GaitEventDetector rules', () => {
  function feed(d: GaitEventDetector, shape: (tMs: number) => number, ms: number, dt = 10) {
    const out: GaitEvent[] = [];
    for (let t = 0, i = 0; t <= ms; t += dt, i++) out.push(...d.push(t, shape(t), i));
    return out;
  }

  it('ignores peaks below the 100 °/s floor', () => {
    const d = new GaitEventDetector();
    expect(feed(d, (t) => 90 * Math.sin((2 * Math.PI * t) / 1000), 5000)).toEqual([]);
    expect(d.threshold).toBe(100);
  });

  it('adapts the threshold to 50% of the median recent peak', () => {
    const d = new GaitEventDetector();
    feed(d, (t) => 400 * Math.sin((2 * Math.PI * t) / 1000), 5000);
    expect(d.threshold).toBeGreaterThan(190);
    expect(d.threshold).toBeLessThanOrEqual(200);
  });

  it('applies the 300 ms refractory period to double peaks', () => {
    const d = new GaitEventDetector();
    // Two peaks 150 ms apart in each 1 s cycle; only the first counts.
    const shape = (t: number) => {
      const c = t % 1000;
      if (c < 100) return 300 * Math.sin((Math.PI * c) / 100);
      if (c >= 150 && c < 250) return 300 * Math.sin((Math.PI * (c - 150)) / 100);
      if (c >= 400 && c < 500) return -150 * Math.sin((Math.PI * (c - 400)) / 100);
      return 0;
    };
    expect(feed(d, shape, 4000).filter((e) => e.type === 'midSwing')).toHaveLength(4);
  });

  it('gives up on heel strike if the gyro never goes negative', () => {
    const d = new GaitEventDetector();
    const shape = (t: number) =>
      t % 1500 < 200 ? 300 * Math.sin((Math.PI * (t % 1500)) / 200) : 5;
    const ev = feed(d, shape, 6000);
    expect(ev.some((e) => e.type === 'midSwing')).toBe(true);
    expect(ev.some((e) => e.type === 'heelStrike')).toBe(false);
  });

  it('reset clears state', () => {
    const d = new GaitEventDetector();
    feed(d, (t) => 400 * Math.sin((2 * Math.PI * t) / 1000), 3000);
    d.reset();
    expect(d.threshold).toBe(100);
    expect(d.finish()).toEqual([]);
  });
});
