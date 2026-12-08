import {
  CUE_TYPE,
  DEFAULT_TARGETS,
  encodeCalibrateStanding,
  encodeSetRate,
  encodeSetTargets,
  encodeStartStream,
  encodeStopStream,
  encodeTestCue,
  type DeviceStatus,
  type Sample,
} from '@/core/protocol';
import { splitStrides } from '@/test/gaitHelpers';
import { MockSource } from './MockSource';

function setup(opts: ConstructorParameters<typeof MockSource>[0] = {}) {
  const source = new MockSource({ now: () => Date.now(), calibrated: true, ...opts });
  const samples: Sample[] = [];
  const statuses: DeviceStatus[] = [];
  const states: string[] = [];
  source.onSample((s) => samples.push(s));
  source.onStatus((s) => statuses.push(s));
  source.onStateChange((s) => states.push(s));
  return { source, samples, statuses, states };
}

describe('MockSource', () => {
  beforeEach(() => {
    vi.useFakeTimers();
  });
  afterEach(() => {
    vi.useRealTimers();
  });

  it('connects, reports status, and streams only after START_STREAM', async () => {
    const { source, samples, statuses, states } = setup();
    await source.connect();
    expect(states).toEqual(['connecting', 'connected']);
    expect(source.state).toBe('connected');
    expect(source.deviceName).toBe('SKO-Brace-DEMO');
    expect(statuses[0]).toMatchObject({ firmware: 'demo-1.0.0', calibrated: true, rateHz: 50 });

    vi.advanceTimersByTime(500);
    expect(samples).toHaveLength(0);

    await source.send(encodeStartStream());
    expect(source.streaming).toBe(true);
    vi.advanceTimersByTime(2000);
    expect(samples.length).toBeGreaterThanOrEqual(99);
    expect(samples.length).toBeLessThanOrEqual(101);
    expect(statuses.length).toBeGreaterThanOrEqual(3); // ~1 Hz

    const stats = source.getStats();
    expect(stats.dropped).toBe(0);
    expect(stats.badPackets).toBe(0);
    expect(stats.rateHz).toBeGreaterThan(45);
    expect(stats.rateHz).toBeLessThan(55);
  });

  it('STOP_STREAM pauses and disconnect stops everything', async () => {
    const { source, samples, states } = setup();
    await source.connect();
    await source.send(encodeStartStream());
    vi.advanceTimersByTime(1000);
    await source.send(encodeStopStream());
    const n = samples.length;
    vi.advanceTimersByTime(1000);
    expect(samples.length).toBe(n);

    await source.disconnect();
    expect(source.state).toBe('disconnected');
    expect(states.at(-1)).toBe('disconnected');
    await expect(source.send(encodeStartStream())).rejects.toThrow(/not connected/);
  });

  it('samples are quantised like real packets (0.01°)', async () => {
    const { source, samples } = setup();
    await source.connect();
    await source.send(encodeStartStream());
    vi.advanceTimersByTime(200);
    for (const s of samples) expect(Math.round(s.knee * 100)).toBeCloseTo(s.knee * 100, 6);
  });

  it('applies SET_TARGETS, SET_RATE, TEST_CUE and CALIBRATE_STANDING', async () => {
    const { source, samples, statuses } = setup({ calibrated: false, activity: 'standing' });
    await source.connect();
    await source.send(encodeSetTargets({ ...DEFAULT_TARGETS, swingMinDeg: 55 }));
    expect(source.simulator.targets.swingMinDeg).toBe(55);

    await source.send(encodeTestCue(CUE_TYPE.AUDIO));
    expect(source.lastTestCue).toBe(CUE_TYPE.AUDIO);

    await source.send(encodeSetRate(100));
    expect(statuses.at(-1)!.rateHz).toBe(100);
    await source.send(encodeStartStream());
    vi.advanceTimersByTime(1000);
    expect(samples.length).toBeGreaterThanOrEqual(99);

    await source.send(encodeCalibrateStanding());
    vi.advanceTimersByTime(3500);
    expect(source.simulator.calibrated).toBe(true);
    expect(Math.abs(samples.at(-1)!.knee)).toBeLessThan(1.5);
    expect(source.lastStatus!.calibrated).toBe(true);
  });

  it('rejects malformed commands', async () => {
    const { source } = setup();
    await source.connect();
    await expect(source.send(Uint8Array.of(0x7f))).rejects.toThrow(/Invalid command/);
  });

  it('produces strides with the selected pattern end to end', async () => {
    const { source, samples } = setup({ pattern: 'stiff-knee' });
    await source.connect();
    await source.send(encodeStartStream());
    vi.advanceTimersByTime(20_000);
    const strides = splitStrides(samples);
    expect(strides.length).toBeGreaterThan(10);
    expect(strides.every((s) => s.peakSwing < 40)).toBe(true);

    source.setPattern('normal');
    samples.length = 0;
    vi.advanceTimersByTime(20_000);
    const later = splitStrides(samples).slice(1);
    expect(later.every((s) => s.peakSwing > 50)).toBe(true);

    source.setActivity('standing');
    samples.length = 0;
    vi.advanceTimersByTime(1000);
    expect(samples.every((s) => Math.abs(s.knee) < 3)).toBe(true);
  });

  it('caps catch-up after a long stall (e.g. a background tab)', async () => {
    let now = 0;
    const source = new MockSource({ now: () => now });
    const samples: Sample[] = [];
    source.onSample((s) => samples.push(s));
    await source.connect();
    await source.send(encodeStartStream());
    now = 60_000; // 60 s without a timer tick
    vi.advanceTimersByTime(20);
    expect(samples.length).toBe(50); // at most 1 s worth
    expect(source.getStats().dropped).toBe(0);
  });

  it('connect is idempotent', async () => {
    const { source, states } = setup();
    await source.connect();
    await source.connect();
    expect(states).toEqual(['connecting', 'connected']);
    await source.disconnect();
  });
});
