import type { FaultEvent, StrideMetrics } from '@/core/analysis';
import { PACKET_LENGTH, encodePacket, parsePacketBytes, type Sample } from '@/core/protocol';

/** Raw samples are stored in 10 s chunks (plan Section 7, SampleChunk). */
export const CHUNK_MS = 10_000;

export interface SampleChunk {
  idx: number;
  /** Sample time of the first and last packet in the chunk (ms, device clock). */
  tStart: number;
  tEnd: number;
  count: number;
  /** `count` protocol v2.0 packets, 20 bytes each, back to back. */
  data: ArrayBuffer;
}

export interface Recording {
  /** Wall-clock start and end (epoch ms). */
  startedAt: number;
  endedAt: number;
  chunks: SampleChunk[];
  strides: StrideMetrics[];
  faults: FaultEvent[];
  /** Sample times the therapist marked with "Mark event". */
  markers: number[];
  sampleCount: number;
  /** Recorded time from first to last sample, pauses included (ms). */
  spanMs: number;
}

/**
 * Collects a live session in memory: raw packets in 10 s chunks (encoded exactly as the
 * brace sends them, so a replay goes through the same parser), plus strides, faults and
 * markers as they arrive. On Stop, LiveHub saves it to IndexedDB (data/sessions.ts).
 */
export class SessionRecorder {
  readonly startedAt: number;
  private readonly chunkMs: number;
  private readonly maxPerChunk: number;

  private readonly chunks: SampleChunk[] = [];
  private readonly strides: StrideMetrics[] = [];
  private readonly faults: FaultEvent[] = [];
  private readonly markers: number[] = [];

  private buf: Uint8Array;
  private count = 0;
  private tStart = 0;
  private tEnd = 0;
  private total = 0;
  private firstT: number | null = null;
  private lastT: number | null = null;
  private finished: Recording | null = null;

  /**
   * @param startedAt wall-clock start (epoch ms)
   * @param chunkMs chunk length in sample time
   * @param maxRateHz highest rate expected; sizes the chunk buffer (one allocation per chunk)
   */
  constructor(startedAt = Date.now(), chunkMs = CHUNK_MS, maxRateHz = 100) {
    this.startedAt = startedAt;
    this.chunkMs = chunkMs;
    this.maxPerChunk = Math.ceil((chunkMs / 1000) * maxRateHz) + 1;
    this.buf = new Uint8Array(this.maxPerChunk * PACKET_LENGTH);
  }

  get sampleCount(): number {
    return this.total;
  }

  get chunkCount(): number {
    return this.chunks.length + (this.count > 0 ? 1 : 0);
  }

  push(s: Sample): void {
    if (this.finished) return;
    if (this.count > 0 && (s.t - this.tStart >= this.chunkMs || this.count >= this.maxPerChunk)) {
      this.closeChunk();
    }
    if (this.count === 0) this.tStart = s.t;
    encodePacket(s, this.buf.subarray(this.count * PACKET_LENGTH));
    this.count++;
    this.total++;
    this.tEnd = s.t;
    this.firstT ??= s.t;
    this.lastT = s.t;
  }

  addStrides(strides: readonly StrideMetrics[]): void {
    if (!this.finished) this.strides.push(...strides);
  }

  addFaults(faults: readonly FaultEvent[]): void {
    if (!this.finished) this.faults.push(...faults);
  }

  /** Mark the current moment (sample time). */
  mark(t: number): void {
    if (!this.finished) this.markers.push(t);
  }

  /** Close the recording. Calling again returns the same result. */
  finish(endedAt = Date.now()): Recording {
    if (this.finished) return this.finished;
    if (this.count > 0) this.closeChunk();
    this.finished = {
      startedAt: this.startedAt,
      endedAt,
      chunks: this.chunks,
      strides: this.strides,
      faults: this.faults,
      markers: this.markers,
      sampleCount: this.total,
      spanMs: this.firstT === null || this.lastT === null ? 0 : this.lastT - this.firstT,
    };
    return this.finished;
  }

  private closeChunk(): void {
    this.chunks.push({
      idx: this.chunks.length,
      tStart: this.tStart,
      tEnd: this.tEnd,
      count: this.count,
      data: this.buf.slice(0, this.count * PACKET_LENGTH).buffer,
    });
    this.count = 0;
  }
}

/** Decode stored chunks back into samples (bad packets are skipped and counted). */
export function decodeChunks(chunks: readonly SampleChunk[]): { samples: Sample[]; bad: number } {
  const samples: Sample[] = [];
  let bad = 0;
  for (const c of chunks) {
    const bytes = new Uint8Array(c.data);
    for (let o = 0; o + PACKET_LENGTH <= bytes.length; o += PACKET_LENGTH) {
      const r = parsePacketBytes(bytes.subarray(o, o + PACKET_LENGTH));
      if (r.ok) samples.push(r.sample);
      else bad++;
    }
  }
  return { samples, bad };
}
