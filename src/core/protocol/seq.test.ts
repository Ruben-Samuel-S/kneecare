import { vectors } from '@/test/protocolVectors';
import { SeqTracker, seqDelta } from './seq';

describe('SeqTracker: sequence vectors', () => {
  it.each(vectors.sequences)('$name', ({ seqs, dropped, duplicates }) => {
    const t = new SeqTracker();
    for (const s of seqs) t.push(s);
    expect(t.snapshot.dropped).toBe(dropped);
    expect(t.snapshot.duplicates).toBe(duplicates);
    expect(t.snapshot.received).toBe(seqs.length);
  });
});

describe('SeqTracker', () => {
  it('returns how many packets were lost before each one', () => {
    const t = new SeqTracker();
    expect(t.push(100)).toBe(0);
    expect(t.push(101)).toBe(0);
    expect(t.push(105)).toBe(3);
  });

  it('treats a large backwards jump as a resync, not a huge drop', () => {
    const t = new SeqTracker();
    t.push(5000);
    t.push(10); // device restarted
    t.push(11);
    expect(t.snapshot.dropped).toBe(0);
    expect(t.snapshot.resyncs).toBe(1);
  });

  it('computes the drop rate over expected packets', () => {
    const t = new SeqTracker();
    [0, 1, 2, 3, 5, 6, 7, 8, 9, 10].forEach((s) => t.push(s)); // seq 4 missing
    expect(t.dropRate).toBeCloseTo(1 / 11, 6);
  });

  it('resync forgets the last seq but keeps totals; reset clears all', () => {
    const t = new SeqTracker();
    t.push(1);
    t.push(3);
    t.resync();
    t.push(900);
    expect(t.snapshot.dropped).toBe(1);
    t.reset();
    expect(t.snapshot).toEqual({ received: 0, dropped: 0, duplicates: 0, resyncs: 0 });
    expect(t.dropRate).toBe(0);
  });

  it('seqDelta wraps modulo 65536', () => {
    expect(seqDelta(65535, 0)).toBe(1);
    expect(seqDelta(0, 65535)).toBe(65535);
    expect(seqDelta(7, 7)).toBe(0);
  });
});
