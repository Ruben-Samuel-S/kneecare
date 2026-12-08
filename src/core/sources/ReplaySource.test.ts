import {
  encodePacket,
  encodeCalibrateStanding,
  encodeStartStream,
  encodeStopStream,
  type Sample,
} from '@/core/protocol';
import { GaitSimulator } from './gaitModel';
import { ReplaySource } from './ReplaySource';
import { samplesToCsv } from './samplesCsv';

function recording(seconds: number): Sample[] {
  const sim = new GaitSimulator({ calibrated: true, seed: 3 });
  return Array.from({ length: seconds * 50 }, () => sim.next());
}

function collect(source: ReplaySource): Sample[] {
  const out: Sample[] = [];
  source.onSample((s) => out.push(s));
  return out;
}

describe('ReplaySource', () => {
  beforeEach(() => {
    vi.useFakeTimers();
  });
  afterEach(() => {
    vi.useRealTimers();
  });

  it('plays samples in real time at 1x', async () => {
    const rec = recording(4);
    const source = ReplaySource.fromSamples(rec, { now: () => Date.now() });
    const out = collect(source);
    await source.connect();
    expect(source.lastStatus).toMatchObject({ firmware: 'replay', rateHz: 50, calibrated: true });
    await source.send(encodeStartStream());
    vi.advanceTimersByTime(1000);
    expect(out.length).toBeGreaterThanOrEqual(50);
    expect(out.length).toBeLessThanOrEqual(52);
    expect(out[0]).toEqual(rec[0]);
    expect(source.position).toBeCloseTo(1000, -2);
    expect(source.getStats().dropped).toBe(0);
  });

  it('plays twice as fast at 2x', async () => {
    const source = ReplaySource.fromSamples(recording(4), { now: () => Date.now(), speed: 2 });
    const out = collect(source);
    await source.connect();
    await source.send(encodeStartStream());
    vi.advanceTimersByTime(1000);
    expect(out.length).toBeGreaterThanOrEqual(100);
    expect(out.length).toBeLessThanOrEqual(102);
  });

  it('pauses with STOP_STREAM, stops at the end and emits ended', async () => {
    const source = ReplaySource.fromSamples(recording(2), { now: () => Date.now() });
    const out = collect(source);
    const ended = vi.fn();
    source.onEnded(ended);
    await source.connect();
    await source.send(encodeStartStream());
    vi.advanceTimersByTime(500);
    await source.send(encodeStopStream());
    const n = out.length;
    vi.advanceTimersByTime(1000);
    expect(out.length).toBe(n);

    await source.send(encodeCalibrateStanding()); // ignored, no error
    await source.send(encodeStartStream());
    vi.advanceTimersByTime(3000);
    expect(out.length).toBe(100);
    expect(ended).toHaveBeenCalledTimes(1);
    expect(source.ended).toBe(true);
    expect(source.streaming).toBe(false);

    // START after the end restarts from the beginning
    await source.send(encodeStartStream());
    vi.advanceTimersByTime(100);
    expect(out.length).toBeGreaterThan(100);
  });

  it('loops without counting the jump as dropped packets', async () => {
    const source = ReplaySource.fromSamples(recording(1), { now: () => Date.now(), loop: true });
    const out = collect(source);
    await source.connect();
    await source.send(encodeStartStream());
    vi.advanceTimersByTime(2500);
    expect(out.length).toBeGreaterThan(110);
    expect(source.getStats().dropped).toBe(0);
    await source.disconnect();
    expect(source.state).toBe('disconnected');
  });

  it('seek jumps to a position', async () => {
    const rec = recording(4);
    const source = ReplaySource.fromSamples(rec, { now: () => Date.now() });
    const out = collect(source);
    await source.connect();
    source.seek(2000);
    await source.send(encodeStartStream());
    vi.advanceTimersByTime(20);
    expect(out[0]!.t - rec[0]!.t).toBeGreaterThanOrEqual(2000);
    expect(source.duration).toBe(rec.at(-1)!.t - rec[0]!.t);
    source.seek(-50);
    expect(source.position).toBe(0);
  });

  it('loads raw packets, skipping bad ones and trailing bytes', () => {
    const rec = recording(1);
    const buf = new Uint8Array(rec.length * 20 + 7);
    rec.forEach((s, i) => encodePacket(s, buf.subarray(i * 20, i * 20 + 20)));
    buf[10 * 20 + 14] = 9; // corrupt phase of packet 10
    const source = ReplaySource.fromPackets(buf.buffer);
    expect(source.sampleCount).toBe(rec.length - 1);
    expect(source.loadReport.badPackets).toBe(1);
    expect(source.loadReport.warnings).toHaveLength(2);
  });

  it('loads CSV and reports readable errors', () => {
    const source = ReplaySource.fromCsv(samplesToCsv(recording(1)));
    expect(source.sampleCount).toBe(50);
    expect(() => ReplaySource.fromCsv('')).toThrow(/empty/);
  });

  it('sorts unsorted samples and validates options', () => {
    const rec = recording(1);
    const source = new ReplaySource([...rec].reverse());
    expect(source.duration).toBeGreaterThan(0);
    expect(() => new ReplaySource([])).toThrow(/no samples/);
    expect(() => (source.speed = 0)).toThrow(RangeError);
    expect(() => (source.speed = 9)).toThrow(RangeError);
    source.speed = 2;
    expect(source.speed).toBe(2);
  });

  it('rejects commands when not connected', async () => {
    const source = ReplaySource.fromSamples(recording(1));
    await expect(source.send(encodeStartStream())).rejects.toThrow(/not connected/);
  });
});
