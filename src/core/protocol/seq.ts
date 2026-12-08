/**
 * Sequence tracking for drop counting (docs/PROTOCOL.md §2.5).
 * Modulo-65536 deltas: 1 = in order, 0 = duplicate, 2..32767 = gap, ≥ 32768 = resync.
 */
export interface SeqStats {
  received: number;
  dropped: number;
  duplicates: number;
  resyncs: number;
}

export function seqDelta(prev: number, next: number): number {
  return (next - prev + 0x10000) % 0x10000;
}

export class SeqTracker {
  private last: number | null = null;
  private stats: SeqStats = { received: 0, dropped: 0, duplicates: 0, resyncs: 0 };

  /** Record a packet. Returns the number of packets dropped just before it. */
  push(seq: number): number {
    this.stats.received++;
    if (this.last === null) {
      this.last = seq;
      return 0;
    }
    const delta = seqDelta(this.last, seq);
    if (delta === 0) {
      this.stats.duplicates++;
      return 0;
    }
    this.last = seq;
    if (delta >= 0x8000) {
      this.stats.resyncs++;
      return 0;
    }
    const lost = delta - 1;
    this.stats.dropped += lost;
    return lost;
  }

  /** Forget the last seq (e.g. after reconnect) but keep totals. */
  resync(): void {
    this.last = null;
  }

  reset(): void {
    this.last = null;
    this.stats = { received: 0, dropped: 0, duplicates: 0, resyncs: 0 };
  }

  get duplicates(): number {
    return this.stats.duplicates;
  }

  get snapshot(): SeqStats {
    return { ...this.stats };
  }

  /** Drop rate as a fraction of expected packets (0–1). */
  get dropRate(): number {
    const expected = this.stats.received - this.stats.duplicates + this.stats.dropped;
    return expected > 0 ? this.stats.dropped / expected : 0;
  }
}
