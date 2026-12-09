import type { FaultEvent, StrideMetrics } from '@/core/analysis';
import { OFFSET, PACKET_LENGTH } from '@/core/protocol';
import { simulate } from '@/test/gaitHelpers';
import { CHUNK_MS, SessionRecorder, decodeChunks } from './SessionRecorder';

describe('SessionRecorder', () => {
  it('stores raw samples in 10 s chunks that decode back exactly', () => {
    const { samples } = simulate({ seed: 3 }, 25); // 50 Hz → 1250 samples
    const rec = new SessionRecorder(1000);
    for (const s of samples) rec.push(s);
    expect(rec.sampleCount).toBe(samples.length);
    expect(rec.chunkCount).toBe(3);

    const r = rec.finish(2000);
    expect(r.chunks).toHaveLength(3);
    expect(r.chunks.map((c) => c.idx)).toEqual([0, 1, 2]);
    expect(r.chunks[0]!.tEnd - r.chunks[0]!.tStart).toBeLessThan(CHUNK_MS);
    expect(r.chunks[1]!.tStart - r.chunks[0]!.tStart).toBeGreaterThanOrEqual(CHUNK_MS);
    for (const c of r.chunks) expect(c.data.byteLength).toBe(c.count * PACKET_LENGTH);
    expect(r.chunks.reduce((a, c) => a + c.count, 0)).toBe(samples.length);
    expect(r).toMatchObject({ startedAt: 1000, endedAt: 2000, sampleCount: samples.length });
    expect(r.spanMs).toBe(samples.at(-1)!.t - samples[0]!.t);

    const { samples: back, bad } = decodeChunks(r.chunks);
    expect(bad).toBe(0);
    expect(back).toHaveLength(samples.length);
    expect(back[500]!.seq).toBe(samples[500]!.seq);
    expect(back[500]!.t).toBe(samples[500]!.t);
    expect(back[500]!.knee).toBeCloseTo(samples[500]!.knee, 1);
  });

  it('starts a new chunk when the buffer is full (rate above the expected maximum)', () => {
    const { samples } = simulate({ seed: 1 }, 2); // 100 samples in 2 s
    const rec = new SessionRecorder(0, 1000, 10); // room for 11 samples per chunk
    for (const s of samples) rec.push(s);
    const r = rec.finish();
    expect(r.chunks.every((c) => c.count <= 11)).toBe(true);
    expect(decodeChunks(r.chunks).samples).toHaveLength(100);
  });

  it('keeps strides, faults and markers; finish is idempotent and freezes it', () => {
    const rec = new SessionRecorder(0);
    rec.addStrides([{ idx: 0 } as StrideMetrics]);
    rec.addFaults([
      { type: 'stiff-knee', t: 5, valueDeg: 30, limitDeg: 40, strideIdx: 0 } as FaultEvent,
    ]);
    rec.mark(1234);
    const r = rec.finish(10);
    expect(r).toMatchObject({ sampleCount: 0, spanMs: 0, markers: [1234], chunks: [] });
    expect(r.strides).toHaveLength(1);
    expect(r.faults).toHaveLength(1);

    const { samples } = simulate({ seed: 2 }, 1);
    rec.push(samples[0]!);
    rec.mark(1);
    rec.addStrides([{ idx: 1 } as StrideMetrics]);
    rec.addFaults([]);
    expect(rec.finish(99)).toBe(r);
    expect(r.sampleCount).toBe(0);
    expect(r.markers).toEqual([1234]);
  });

  it('counts bad packets when decoding a corrupt chunk', () => {
    const { samples } = simulate({ seed: 4 }, 1);
    const rec = new SessionRecorder(0);
    for (const s of samples.slice(0, 3)) rec.push(s);
    const chunk = rec.finish().chunks[0]!;
    const bytes = new Uint8Array(chunk.data.slice(0));
    bytes[PACKET_LENGTH + OFFSET.phase] = 9; // packet 2: invalid gait phase
    const out = decodeChunks([{ ...chunk, data: bytes.buffer }]);
    expect(out.samples).toHaveLength(2);
    expect(out.bad).toBe(1);
  });
});
