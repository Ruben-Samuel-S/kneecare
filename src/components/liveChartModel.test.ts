import type { FaultEvent, GaitEvent } from '@/core/analysis';
import { arcPath, dialFraction, dialPoint, dialZone } from './kneeDialGeometry';
import { legPoints } from './legGeometry';
import { chartMarkers, interpolateY, peakIndex, phaseBands } from './liveChartModel';

const ev = (type: GaitEvent['type'], t: number): GaitEvent => ({ type, t, index: 0, gyro: 0 });
const fault = (type: FaultEvent['type'], t: number, valueDeg: number): FaultEvent => ({
  type,
  t,
  valueDeg,
  limitDeg: type === 'stiff-knee' ? 40 : 0,
  strideIdx: null,
});

describe('phaseBands', () => {
  it('builds stance/swing bands from heel strike and toe-off, clipped to the window', () => {
    // latest sample at 20 s, window 10 s
    const events = [
      ev('heelStrike', 9000), // starts before the window
      ev('toeOff', 10_600),
      ev('midSwing', 11_000), // ignored
      ev('heelStrike', 11_200),
      ev('toeOff', 18_000),
    ];
    expect(phaseBands(events, 20_000, 10)).toEqual([
      { phase: 'stance', from: -10, to: -9.4 },
      { phase: 'swing', from: -9.4, to: -8.8 },
      { phase: 'stance', from: -8.8, to: -2 },
      { phase: 'swing', from: -2, to: 0 },
    ]);
  });

  it('drops bands fully outside the window and repeated events of one phase', () => {
    const events = [ev('heelStrike', 1000), ev('toeOff', 2000), ev('toeOff', 2100)];
    expect(phaseBands(events, 20_000, 10)).toEqual([{ phase: 'swing', from: -10, to: 0 }]);
    expect(phaseBands([], 20_000, 10)).toEqual([]);
  });
});

describe('chartMarkers', () => {
  it('places events, faults and marks inside the window', () => {
    const events = [
      ev('heelStrike', 5000),
      ev('toeOff', 15_000),
      ev('midSwing', 15_300),
      ev('heelStrike', 16_000),
    ];
    const faults = [
      fault('stiff-knee', 16_000, 31),
      fault('hyperextension', 17_000, -4),
      fault('stiff-knee', 1000, 30),
    ];
    const out = chartMarkers(events, faults, [19_000, 2000], 20_000, 10);
    expect(out).toEqual([
      { kind: 'toeOff', x: -5 },
      { kind: 'heelStrike', x: -4 },
      { kind: 'stiff-knee', x: -4, deg: 31, searchFrom: -5 },
      { kind: 'hyperextension', x: -3, deg: -4 },
      { kind: 'mark', x: -1 },
    ]);
  });

  it('a stiff-knee fault with no toe-off yet has no search range', () => {
    const [m] = chartMarkers([], [fault('stiff-knee', 19_000, 20)], [], 20_000, 10);
    expect(m).toEqual({ kind: 'stiff-knee', x: -1, deg: 20 });
  });
});

describe('interpolateY and peakIndex', () => {
  const xs = [-3, -2, -1, 0];
  const ys = [0, 10, 40, 20];
  it('interpolates linearly and clamps at the ends', () => {
    expect(interpolateY(xs, ys, 4, -1.5)).toBe(25);
    expect(interpolateY(xs, ys, 4, -2)).toBe(10);
    expect(interpolateY(xs, ys, 4, -9)).toBe(0);
    expect(interpolateY(xs, ys, 4, 5)).toBe(20);
    expect(interpolateY(xs, ys, 0, 0)).toBeNaN();
    expect(interpolateY([0, 1, 1], [0, 5, 7], 3, 0.5)).toBe(2.5);
  });
  it('finds the peak inside a range', () => {
    expect(peakIndex(xs, ys, 4, -3, 0)).toBe(2);
    expect(peakIndex(xs, ys, 4, -3, -1.5)).toBe(1);
    expect(peakIndex(xs, ys, 4, 1, 2)).toBe(-1);
  });
});

describe('dial and leg geometry', () => {
  it('maps −10…100° onto a half circle, clamped', () => {
    expect(dialFraction(-10)).toBe(0);
    expect(dialFraction(45)).toBe(0.5);
    expect(dialFraction(500)).toBe(1);
    expect(dialPoint(-10).x).toBeCloseTo(20);
    expect(dialPoint(45).y).toBeCloseTo(28);
    expect(arcPath(-10, 100)).toMatch(/^M 20\.00 128\.00 A 100 100 0 0 1 220\.00 128\.00$/);
  });
  it('classifies the zone', () => {
    expect(dialZone(-3, 40, 0)).toBe('hyper');
    expect(dialZone(45, 40, 0)).toBe('target');
    expect(dialZone(20, 40, 0)).toBe('normal');
    expect(dialZone(null, 40, 0)).toBe('none');
    expect(dialZone(Number.NaN, 40, 0)).toBe('none');
  });
  it('bends the leg: straight leg is vertical, flexion folds the shank back', () => {
    const straight = legPoints(0, 0);
    expect(straight.knee.x).toBeCloseTo(straight.hip.x);
    expect(straight.ankle.x).toBeCloseTo(straight.hip.x);
    const bent = legPoints(0, 60);
    expect(bent.ankle.x).toBeLessThan(bent.knee.x);
    expect(bent.ankle.y).toBeLessThan(straight.ankle.y);
  });
});
