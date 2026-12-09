import {
  DEVICE_NAME_PREFIX,
  SERVICE_UUID,
  encodeSetTargets,
  encodeStartStream,
  encodeStopStream,
  encodeTestCue,
  DEFAULT_TARGETS,
  type DeviceStatus,
  type Sample,
} from '@/core/protocol';
import { FakeBluetooth, chooserCancelled, sample } from '@/test/fakeBluetooth';
import { BleCancelledError, BleSource, isBleCancel } from './BleSource';
import { getBluetooth } from './webBluetooth';

function setup(delays = [10, 20, 30]) {
  const bt = new FakeBluetooth();
  const source = new BleSource({ bluetooth: bt, reconnectDelaysMs: delays, now: () => Date.now() });
  const samples: Sample[] = [];
  const statuses: DeviceStatus[] = [];
  const states: string[] = [];
  source.onSample((s) => samples.push(s));
  source.onStatus((s) => statuses.push(s));
  source.onStateChange((s) => states.push(s));
  return { bt, brace: bt.brace, source, samples, statuses, states };
}

describe('BleSource', () => {
  it('asks for braces by service UUID or SKO-Brace name, then connects and subscribes', async () => {
    const { bt, brace, source, statuses, states } = setup();
    await source.connect();
    expect(bt.lastOptions).toEqual({
      filters: [{ services: [SERVICE_UUID] }, { namePrefix: DEVICE_NAME_PREFIX }],
      optionalServices: [SERVICE_UUID],
    });
    expect(states).toEqual(['connecting', 'connected']);
    expect(source.deviceName).toBe('SKO-Brace-1A2B');
    expect(source.kind).toBe('ble');
    expect(brace.data.notifying).toBe(true);
    expect(brace.status.notifying).toBe(true);
    // Status was read once on connect
    expect(statuses[0]).toMatchObject({ firmware: '1.2.3', battery: 64, calibrated: true });
    expect(source.lastStatus?.battery).toBe(64);
    await source.connect(); // already connected: no-op
    expect(brace.connectCalls).toBe(1);
  });

  it('parses Data notifications, counts seq gaps as drops and bad packets without throwing', async () => {
    const { brace, source, samples } = setup();
    await source.connect();
    brace.sendSample(sample(1));
    brace.sendSample(sample(2));
    brace.sendSample(sample(5)); // 3 and 4 lost
    brace.data.emit(new Uint8Array(7)); // wrong length
    brace.sendSample(sample(5)); // duplicate
    expect(samples.map((s) => s.seq)).toEqual([1, 2, 5]);
    expect(samples[0]).toMatchObject({ knee: 10, thigh: 15, flags: 1 });
    const stats = source.getStats();
    expect(stats).toMatchObject({ packets: 3, dropped: 2, duplicates: 1, badPackets: 1 });
    expect(stats.lastError).toMatch(/bad packet: length/);

    brace.sendStatus({
      firmware: '1.2.4',
      battery: 63,
      calibrated: false,
      rateHz: 25,
      errorCode: 0,
    });
    expect(source.lastStatus).toMatchObject({ firmware: '1.2.4', rateHz: 25 });
    brace.status.emit(new TextEncoder().encode('{nope'));
    expect(source.getStats().lastError).toBe('bad status: json');
  });

  it('writes Control commands in order, tracks streaming, rejects bad or early commands', async () => {
    const { brace, source } = setup();
    await expect(source.send(encodeStartStream())).rejects.toThrow('not connected');
    await source.connect();
    await expect(source.send(new Uint8Array([0x7f]))).rejects.toThrow('Invalid command (opcode)');

    // the first write is slow; the second must still go out after it
    let release!: () => void;
    brace.control.writeImpl = (v) =>
      v[0] === 0x20 ? new Promise<void>((r) => (release = r)) : Promise.resolve();
    const a = source.send(encodeSetTargets(DEFAULT_TARGETS));
    const b = source.send(encodeStartStream());
    await Promise.resolve();
    expect(brace.control.writes).toHaveLength(0);
    release();
    await Promise.all([a, b]);
    expect(brace.control.writes.map((w) => w[0])).toEqual([0x20, 0x01]);
    expect(source.streaming).toBe(true);

    brace.control.writeImpl = null;
    await source.send(encodeTestCue(1));
    await source.send(encodeStopStream());
    expect(source.streaming).toBe(false);

    // a failed write rejects but does not block later writes
    brace.control.writeImpl = () => Promise.reject(new Error('GATT busy'));
    await expect(source.send(encodeTestCue(2))).rejects.toThrow('GATT busy');
    brace.control.writeImpl = null;
    await source.send(encodeTestCue(2));
    expect(brace.control.writes.at(-1)).toEqual(encodeTestCue(2));
  });

  it('falls back to writeValue when writeValueWithResponse is missing', async () => {
    const { brace, source } = setup();
    await source.connect();
    const writes: Uint8Array[] = [];
    Object.assign(brace.control, {
      writeValueWithResponse: undefined,
      writeValue: async (v: Uint8Array) => {
        writes.push(v);
      },
    });
    await source.send(encodeStartStream());
    expect(writes).toHaveLength(1);
    Object.assign(brace.control, { writeValue: undefined });
    await expect(source.send(encodeStopStream())).rejects.toThrow('not writable');
  });

  describe('link loss', () => {
    beforeEach(() => vi.useFakeTimers());
    afterEach(() => vi.useRealTimers());

    it('reconnects, then restores targets and the stream', async () => {
      const { brace, source, states, samples } = setup();
      await source.connect();
      await source.send(encodeSetTargets({ ...DEFAULT_TARGETS, swingMinDeg: 45 }));
      await source.send(encodeStartStream());
      brace.control.writes.length = 0;

      brace.failConnects = 1; // first try fails, second works
      brace.dropLink();
      expect(source.state).toBe('reconnecting');
      expect(source.getStats().lastError).toBe('Bluetooth link lost');
      await vi.advanceTimersByTimeAsync(10);
      expect(source.state).toBe('reconnecting');
      await vi.advanceTimersByTimeAsync(20);
      expect(source.state).toBe('connected');
      expect(states).toEqual(['connecting', 'connected', 'reconnecting', 'connected']);
      expect(brace.control.writes.map((w) => w[0])).toEqual([0x20, 0x01]);
      expect(brace.control.writes[0]).toEqual(
        encodeSetTargets({ ...DEFAULT_TARGETS, swingMinDeg: 45 }),
      );
      // listeners were not doubled by the reconnect
      expect(brace.data.listenerCount).toBe(1);
      brace.sendSample(sample(10));
      expect(samples).toHaveLength(1);
    });

    it('gives up after 3 tries with an error; connect() then reuses the device', async () => {
      const { bt, brace, source, states } = setup();
      await source.connect();
      await source.send(encodeStartStream());
      brace.failConnects = 3;
      brace.dropLink();
      await vi.advanceTimersByTimeAsync(100);
      expect(source.state).toBe('error');
      expect(states.at(-1)).toBe('error');
      expect(source.streaming).toBe(false);
      expect(source.getStats().lastError).toMatch(/after 3 tries \(GATT connect failed\)/);

      bt.lastOptions = null;
      await source.connect();
      expect(bt.lastOptions).toBeNull(); // no chooser the second time
      expect(source.state).toBe('connected');
    });

    it('does not reconnect after the user disconnects, or when disconnected mid-retry', async () => {
      const { brace, source, states } = setup();
      await source.connect();
      await source.disconnect();
      expect(source.state).toBe('disconnected');
      expect(brace.connected).toBe(false);
      await vi.advanceTimersByTimeAsync(100);
      expect(states.at(-1)).toBe('disconnected');

      await source.connect();
      brace.failConnects = 5;
      brace.dropLink();
      await vi.advanceTimersByTimeAsync(10);
      await source.disconnect();
      await vi.advanceTimersByTimeAsync(100);
      expect(source.state).toBe('disconnected');
    });
  });

  it('treats a closed chooser as a cancel, not an error', async () => {
    const { bt, source, states } = setup();
    bt.error = chooserCancelled();
    await expect(source.connect()).rejects.toBeInstanceOf(BleCancelledError);
    expect(states).toEqual(['connecting', 'disconnected']);
    expect(isBleCancel(new BleCancelledError())).toBe(true);
    expect(isBleCancel(chooserCancelled())).toBe(true);
    expect(isBleCancel(new Error('other'))).toBe(false);
  });

  it('reports connect failures as an error state', async () => {
    const { bt, brace, source } = setup();
    bt.error = new Error('Bluetooth adapter not available.');
    await expect(source.requestDevice()).rejects.toThrow('adapter not available');
    bt.error = null;
    brace.failConnects = 1;
    await expect(source.connect()).rejects.toThrow('GATT connect failed');
    expect(source.state).toBe('error');
    expect(source.getStats().lastError).toBe('GATT connect failed');

    const noBt = new BleSource({ bluetooth: null });
    await expect(noBt.connect()).rejects.toThrow('Web Bluetooth is not available');
  });

  it('still connects when the first Status read fails', async () => {
    const { brace, source, statuses } = setup();
    brace.status.readValueImpl = () => Promise.reject(new Error('read failed'));
    await source.connect();
    expect(statuses).toHaveLength(0);
    expect(source.state).toBe('connected');
  });

  it('getBluetooth finds navigator.bluetooth only when it is usable', () => {
    const bt = new FakeBluetooth();
    expect(getBluetooth({ bluetooth: bt })).toBe(bt);
    expect(getBluetooth({})).toBeNull();
    expect(getBluetooth({ bluetooth: {} })).toBeNull();
    expect(getBluetooth(undefined)).toBeNull();
    expect(new BleSource().kind).toBe('ble'); // jsdom has no navigator.bluetooth
  });
});
