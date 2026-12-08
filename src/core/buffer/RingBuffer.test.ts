import type { Sample } from '@/core/protocol';
import { RingBuffer } from './RingBuffer';

const sample = (i: number): Sample => ({
  seq: i & 0xffff,
  t: 1000 + i * 20,
  knee: i * 0.5,
  thigh: i,
  shank: i * 0.5,
  gyro: -i,
  phase: (i % 3) as 0 | 1 | 2,
  events: i % 16,
  fsrHeel: i % 256,
  fsrFore: 0,
  flags: 1,
  battery: 80,
});

describe('RingBuffer', () => {
  it('holds 30 s at 50 Hz by default', () => {
    expect(RingBuffer.forDuration().capacity).toBe(1500);
    expect(RingBuffer.forDuration(10, 100).capacity).toBe(1000);
  });

  it('rejects a bad capacity', () => {
    expect(() => new RingBuffer(0)).toThrow(RangeError);
    expect(() => new RingBuffer(2.5)).toThrow(RangeError);
  });

  it('returns samples oldest-first before it is full', () => {
    const rb = new RingBuffer(5);
    for (let i = 0; i < 3; i++) rb.push(sample(i));
    expect(rb.size).toBe(3);
    expect(rb.isFull).toBe(false);
    expect(rb.at(0)).toEqual(sample(0));
    expect(rb.latest()).toEqual(sample(2));
    expect(rb.at(3)).toBeUndefined();
  });

  it('overwrites the oldest samples when it wraps', () => {
    const rb = new RingBuffer(4);
    for (let i = 0; i < 10; i++) rb.push(sample(i));
    expect(rb.size).toBe(4);
    expect(rb.isFull).toBe(true);
    expect(rb.totalPushed).toBe(10);
    expect(rb.toArray().map((s) => s.seq)).toEqual([6, 7, 8, 9]);
    expect(rb.at(-1)!.seq).toBe(9);
    expect(rb.at(-4)!.seq).toBe(6);
    expect(rb.at(-5)).toBeUndefined();
    expect(rb.value('knee', 0)).toBeCloseTo(3);
    expect(rb.value('t', -1)).toBe(1000 + 9 * 20);
    expect(rb.value('knee', 99)).toBeNaN();
  });

  it('copyChannel writes the newest values in time order into a reused array', () => {
    const rb = new RingBuffer(4);
    for (let i = 0; i < 6; i++) rb.push(sample(i)); // holds 2..5
    const out = new Float64Array(4);
    expect(rb.copyChannel('thigh', out)).toBe(4);
    expect(Array.from(out)).toEqual([2, 3, 4, 5]);
    expect(rb.copyChannel('thigh', out, 2)).toBe(2);
    expect(Array.from(out.subarray(0, 2))).toEqual([4, 5]);
    expect(rb.copyChannel('thigh', new Float64Array(1))).toBe(1); // limited by target size
  });

  it('countSince finds the window for the last N ms', () => {
    const rb = new RingBuffer(100);
    for (let i = 0; i < 150; i++) rb.push(sample(i)); // t = 2000 .. 3980
    expect(rb.countSince(3980)).toBe(1);
    expect(rb.countSince(3000)).toBe(50);
    expect(rb.countSince(0)).toBe(100);
    expect(rb.countSince(5000)).toBe(0);
  });

  it('clear empties it', () => {
    const rb = new RingBuffer(3);
    rb.push(sample(1));
    rb.clear();
    expect(rb.size).toBe(0);
    expect(rb.totalPushed).toBe(0);
    expect(rb.latest()).toBeUndefined();
    expect(rb.toArray()).toEqual([]);
  });

  it('keeps 0.01° resolution for angles', () => {
    const rb = new RingBuffer(2);
    rb.push({ ...sample(0), knee: 62.34 });
    expect(rb.latest()!.knee).toBeCloseTo(62.34, 4);
  });
});
