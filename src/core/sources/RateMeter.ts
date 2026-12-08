/** Measures events per second over ~1 s windows. `now` is injectable for tests. */
export class RateMeter {
  private windowStart: number | null = null;
  private count = 0;
  private last = -Infinity;
  private rate = 0;

  private readonly now: () => number;
  private readonly windowMs: number;
  private readonly staleMs: number;

  constructor(now: () => number = () => performance.now(), windowMs = 1000, staleMs = 2000) {
    this.now = now;
    this.windowMs = windowMs;
    this.staleMs = staleMs;
  }

  tick(): void {
    const t = this.now();
    this.last = t;
    if (this.windowStart === null) {
      this.windowStart = t;
      this.count = 0;
      return;
    }
    this.count++;
    const elapsed = t - this.windowStart;
    if (elapsed >= this.windowMs) {
      this.rate = (this.count * 1000) / elapsed;
      this.windowStart = t;
      this.count = 0;
    }
  }

  /** Current rate in Hz; 0 if nothing arrived recently. */
  get hz(): number {
    return this.now() - this.last > this.staleMs ? 0 : this.rate;
  }

  reset(): void {
    this.windowStart = null;
    this.count = 0;
    this.last = -Infinity;
    this.rate = 0;
  }
}
