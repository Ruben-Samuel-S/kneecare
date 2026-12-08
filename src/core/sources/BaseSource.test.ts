import { encodePacket, encodeStatus, type Sample } from '@/core/protocol';
import { vectors } from '@/test/protocolVectors';
import { BaseSource } from './BaseSource';

/** Minimal concrete source that lets the test feed raw notifications. */
class TestSource extends BaseSource {
  readonly kind = 'ble' as const;
  constructor() {
    super(() => Date.now());
  }
  async connect() {
    this.setState('connected');
  }
  async disconnect() {
    this.setState('disconnected');
  }
  async send() {}
  feed(bytes: Uint8Array) {
    this.handlePacket(new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength));
  }
  feedStatus(input: string | Uint8Array) {
    return this.handleStatus(input);
  }
  fail(message: string) {
    this.setState('error', message);
  }
}

const base = vectors.packets[0]!.decoded;
const packet = (seq: number): Uint8Array => encodePacket({ ...base, seq } as Sample);

describe('BaseSource', () => {
  it('counts bad packets without emitting or throwing', () => {
    const src = new TestSource();
    const got = vi.fn();
    src.onSample(got);
    src.feed(packet(1));
    expect(() => src.feed(new Uint8Array(19))).not.toThrow();
    const bad = packet(2);
    bad[14] = 7; // invalid phase
    src.feed(bad);
    expect(got).toHaveBeenCalledTimes(1);
    expect(src.getStats()).toMatchObject({
      packets: 1,
      badPackets: 2,
      lastError: 'bad packet: phase',
    });
  });

  it('drops duplicate packets and counts gaps', () => {
    const src = new TestSource();
    const got = vi.fn();
    src.onSample(got);
    [1, 1, 2, 5].forEach((s) => src.feed(packet(s)));
    expect(got).toHaveBeenCalledTimes(3);
    expect(src.getStats()).toMatchObject({ packets: 3, duplicates: 1, dropped: 2 });
    expect(src.getStats().dropRate).toBeCloseTo(2 / 5);

    src.resetStats();
    expect(src.getStats()).toMatchObject({
      packets: 0,
      dropped: 0,
      badPackets: 0,
      lastError: null,
    });
  });

  it('parses status and keeps the last one; bad status is recorded, not thrown', () => {
    const src = new TestSource();
    const statuses = vi.fn();
    src.onStatus(statuses);
    const status = vectors.status[0]!.decoded;
    expect(src.feedStatus(encodeStatus(status)).ok).toBe(true);
    expect(src.lastStatus).toEqual(status);
    expect(src.feedStatus('{oops').ok).toBe(false);
    expect(statuses).toHaveBeenCalledTimes(1);
    expect(src.getStats().lastError).toBe('bad status: json');
  });

  it('emits state changes once per change and reports errors', async () => {
    const src = new TestSource();
    const states: [string, string | undefined][] = [];
    src.onStateChange((s, e) => states.push([s, e]));
    await src.connect();
    await src.connect(); // same state: no event
    src.fail('GATT server disconnected');
    expect(states).toEqual([
      ['connected', undefined],
      ['error', 'GATT server disconnected'],
    ]);
    expect(src.getStats().lastError).toBe('GATT server disconnected');
    expect(src.streaming).toBe(false);
    expect(src.deviceName).toBeNull();
  });
});
