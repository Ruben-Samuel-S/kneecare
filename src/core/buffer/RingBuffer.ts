import type { GaitPhase, Sample } from '@/core/protocol';

/** Numeric channels stored per sample. */
export type Channel = keyof Sample;

type NumericArray = Float64Array | Float32Array | Uint16Array | Uint8Array;

/** Default window: last 30 s at 50 Hz (plan Section 4.2). */
export const DEFAULT_BUFFER_SECONDS = 30;

/**
 * Fixed-capacity ring buffer of samples, stored as one typed array per channel
 * (struct of arrays). `push` never allocates, so it is safe at 50–100 Hz.
 * Index 0 is the oldest sample held, `size - 1` the newest.
 * Assumes sample time `t` never decreases (true for one device session).
 */
export class RingBuffer {
  readonly capacity: number;
  private head = 0; // next write position
  private count = 0;
  private pushed = 0;

  private readonly ch: Record<Channel, NumericArray>;

  constructor(capacity: number) {
    if (!Number.isInteger(capacity) || capacity <= 0) {
      throw new RangeError(`capacity must be a positive integer, got ${capacity}`);
    }
    this.capacity = capacity;
    this.ch = {
      seq: new Uint16Array(capacity),
      t: new Float64Array(capacity),
      knee: new Float32Array(capacity),
      thigh: new Float32Array(capacity),
      shank: new Float32Array(capacity),
      gyro: new Float32Array(capacity),
      phase: new Uint8Array(capacity),
      events: new Uint8Array(capacity),
      fsrHeel: new Uint8Array(capacity),
      fsrFore: new Uint8Array(capacity),
      flags: new Uint8Array(capacity),
      battery: new Uint8Array(capacity),
    };
  }

  /** Buffer sized to hold `seconds` of data at `rateHz`. */
  static forDuration(seconds = DEFAULT_BUFFER_SECONDS, rateHz = 50): RingBuffer {
    return new RingBuffer(Math.ceil(seconds * rateHz));
  }

  get size(): number {
    return this.count;
  }

  get isFull(): boolean {
    return this.count === this.capacity;
  }

  /** Total samples ever pushed (keeps counting after the buffer wraps). */
  get totalPushed(): number {
    return this.pushed;
  }

  push(s: Sample): void {
    const i = this.head;
    const c = this.ch;
    c.seq[i] = s.seq;
    c.t[i] = s.t;
    c.knee[i] = s.knee;
    c.thigh[i] = s.thigh;
    c.shank[i] = s.shank;
    c.gyro[i] = s.gyro;
    c.phase[i] = s.phase;
    c.events[i] = s.events;
    c.fsrHeel[i] = s.fsrHeel;
    c.fsrFore[i] = s.fsrFore;
    c.flags[i] = s.flags;
    c.battery[i] = s.battery;
    this.head = (i + 1) % this.capacity;
    if (this.count < this.capacity) this.count++;
    this.pushed++;
  }

  clear(): void {
    this.head = 0;
    this.count = 0;
    this.pushed = 0;
  }

  /** Physical array index of logical index `i` (0 = oldest). */
  private phys(i: number): number {
    return (this.head - this.count + i + this.capacity) % this.capacity;
  }

  /** Normalises negative indexes (-1 = newest). Returns -1 if out of range. */
  private logical(i: number): number {
    const li = i < 0 ? this.count + i : i;
    return li >= 0 && li < this.count ? li : -1;
  }

  /** One channel value without allocating. 0 = oldest, -1 = newest. NaN if out of range. */
  value(channel: Channel, i: number): number {
    const li = this.logical(i);
    return li < 0 ? NaN : (this.ch[channel][this.phys(li)] as number);
  }

  /** Sample at logical index (0 = oldest, -1 = newest). Allocates one object. */
  at(i: number): Sample | undefined {
    const li = this.logical(i);
    if (li < 0) return undefined;
    const p = this.phys(li);
    const c = this.ch;
    return {
      seq: c.seq[p] as number,
      t: c.t[p] as number,
      knee: c.knee[p] as number,
      thigh: c.thigh[p] as number,
      shank: c.shank[p] as number,
      gyro: c.gyro[p] as number,
      phase: c.phase[p] as GaitPhase,
      events: c.events[p] as number,
      fsrHeel: c.fsrHeel[p] as number,
      fsrFore: c.fsrFore[p] as number,
      flags: c.flags[p] as number,
      battery: c.battery[p] as number,
    };
  }

  latest(): Sample | undefined {
    return this.at(-1);
  }

  /**
   * Copy the newest `count` values of a channel into `target`, oldest first, starting at
   * target[0]. Returns how many were copied. No allocation: reuse `target` every frame.
   */
  copyChannel(
    channel: Channel,
    target: { [index: number]: number; length: number },
    count = this.count,
  ): number {
    const n = Math.min(count, this.count, target.length);
    const src = this.ch[channel];
    const start = this.count - n;
    for (let k = 0; k < n; k++) {
      target[k] = src[this.phys(start + k)] as number;
    }
    return n;
  }

  /** Number of newest samples with t >= tMs (binary search, O(log n)). */
  countSince(tMs: number): number {
    let lo = 0;
    let hi = this.count;
    const t = this.ch.t;
    while (lo < hi) {
      const mid = (lo + hi) >>> 1;
      if ((t[this.phys(mid)] as number) < tMs) lo = mid + 1;
      else hi = mid;
    }
    return this.count - lo;
  }

  /** Newest `count` samples as objects, oldest first (allocates: not for per-frame use). */
  toArray(count = this.count): Sample[] {
    const n = Math.min(count, this.count);
    const out: Sample[] = [];
    for (let k = this.count - n; k < this.count; k++) {
      const s = this.at(k);
      if (s) out.push(s);
    }
    return out;
  }
}
