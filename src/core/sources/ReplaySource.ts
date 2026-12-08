import { FLAG, OPCODE, PACKET_LENGTH, parsePacketBytes, type Sample } from '@/core/protocol';
import { BaseSource } from './BaseSource';
import { Emitter, type Unsubscribe } from './Emitter';
import { parseSamplesCsv } from './samplesCsv';

export interface ReplayOptions {
  /** Playback speed, e.g. 1 or 2 (default 1). */
  speed?: number;
  /** Start again at the end instead of stopping (default false). */
  loop?: boolean;
  /** Wall clock in ms (injectable for tests). */
  now?: () => number;
  /** Timer interval in ms (default 20). */
  tickMs?: number;
  /** Shown as the device name, e.g. "Replay · P-001 · 15 Dec". */
  name?: string;
}

export interface ReplayLoadReport {
  samples: number;
  badPackets: number;
  warnings: string[];
}

export const MAX_REPLAY_SPEED = 8;

/**
 * Plays recorded samples back in real time (× speed) through the DataSource interface, so the
 * live screen and analysis work on recordings exactly as on the brace.
 * START_STREAM plays, STOP_STREAM pauses; other commands are accepted and ignored.
 */
export class ReplaySource extends BaseSource {
  readonly kind = 'replay' as const;
  readonly loadReport: ReplayLoadReport;

  private readonly samples: readonly Sample[];
  private readonly t0: number;
  private readonly loop: boolean;
  private readonly tickMs: number;
  private readonly name: string;
  private _speed: number;
  private idx = 0;
  private pos = 0; // playback position (device ms from the first sample)
  private lastTick = 0;
  private timer: ReturnType<typeof setInterval> | null = null;
  private readonly endedEmitter = new Emitter<[]>();

  constructor(samples: readonly Sample[], opts: ReplayOptions = {}, report?: ReplayLoadReport) {
    super(opts.now);
    if (samples.length === 0) throw new Error('Nothing to replay: no samples');
    const sorted = samples.every((s, i) => i === 0 || s.t >= samples[i - 1]!.t);
    this.samples = sorted ? samples : [...samples].sort((a, b) => a.t - b.t);
    this.t0 = this.samples[0]!.t;
    this.loop = opts.loop ?? false;
    this.tickMs = opts.tickMs ?? 20;
    this.name = opts.name ?? 'Replay';
    this._speed = 1;
    this.speed = opts.speed ?? 1;
    this.loadReport = report ?? { samples: samples.length, badPackets: 0, warnings: [] };
  }

  /** Samples from a saved session. */
  static fromSamples(samples: readonly Sample[], opts?: ReplayOptions): ReplaySource {
    return new ReplaySource(samples, opts);
  }

  /** Concatenated raw 20-byte packets (as stored in session SampleChunks). */
  static fromPackets(data: Uint8Array | ArrayBuffer, opts?: ReplayOptions): ReplaySource {
    const bytes = data instanceof Uint8Array ? data : new Uint8Array(data);
    const samples: Sample[] = [];
    let bad = 0;
    const warnings: string[] = [];
    const whole = Math.floor(bytes.length / PACKET_LENGTH);
    for (let i = 0; i < whole; i++) {
      const r = parsePacketBytes(bytes.subarray(i * PACKET_LENGTH, (i + 1) * PACKET_LENGTH));
      if (r.ok) samples.push(r.sample);
      else bad++;
    }
    if (bytes.length % PACKET_LENGTH !== 0) {
      warnings.push(`${bytes.length % PACKET_LENGTH} trailing byte(s) ignored.`);
    }
    if (bad > 0) warnings.push(`${bad} bad packet(s) skipped.`);
    return new ReplaySource(samples, opts, { samples: samples.length, badPackets: bad, warnings });
  }

  /** CSV text (exported session or hardware Serial log). Throws Error with a readable message. */
  static fromCsv(text: string, opts?: ReplayOptions): ReplaySource {
    const r = parseSamplesCsv(text);
    if (!r.ok) throw new Error(r.error);
    return new ReplaySource(r.samples, opts, {
      samples: r.samples.length,
      badPackets: 0,
      warnings: r.warnings,
    });
  }

  get speed(): number {
    return this._speed;
  }
  set speed(v: number) {
    if (!Number.isFinite(v) || v <= 0 || v > MAX_REPLAY_SPEED) {
      throw new RangeError(`speed must be > 0 and <= ${MAX_REPLAY_SPEED}, got ${v}`);
    }
    this._speed = v;
  }

  /** Recording length in ms. */
  get duration(): number {
    return this.samples[this.samples.length - 1]!.t - this.t0;
  }
  /** Playback position in ms from the start. */
  get position(): number {
    return Math.min(this.pos, this.duration);
  }
  get sampleCount(): number {
    return this.samples.length;
  }
  get ended(): boolean {
    return this.idx >= this.samples.length;
  }

  onEnded(listener: () => void): Unsubscribe {
    return this.endedEmitter.on(listener);
  }

  /** Jump to a position (ms from the start). */
  seek(ms: number): void {
    this.pos = Math.max(0, Math.min(ms, this.duration));
    let lo = 0;
    let hi = this.samples.length;
    while (lo < hi) {
      const mid = (lo + hi) >>> 1;
      if (this.samples[mid]!.t - this.t0 < this.pos) lo = mid + 1;
      else hi = mid;
    }
    this.idx = lo;
    this.seq.resync();
  }

  async connect(): Promise<void> {
    if (this.state === 'connected') return;
    this.setState('connecting');
    await Promise.resolve();
    this._deviceName = this.name;
    this.setState('connected');
    const first = this.samples[0]!;
    this.emitStatus({
      firmware: 'replay',
      battery: first.battery,
      calibrated: (first.flags & FLAG.CALIBRATED) !== 0,
      rateHz: this.estimateRate(),
      errorCode: 0,
    });
  }

  async disconnect(): Promise<void> {
    this.pause();
    this.setState('disconnected');
  }

  async send(command: Uint8Array): Promise<void> {
    if (this.state !== 'connected') throw new Error('Replay is not connected');
    if (command[0] === OPCODE.START_STREAM) this.play();
    else if (command[0] === OPCODE.STOP_STREAM) this.pause();
  }

  private play(): void {
    if (this._streaming) return;
    if (this.ended) this.seek(0);
    this._streaming = true;
    this.lastTick = this.now();
    this.timer = setInterval(() => this.tick(), this.tickMs);
  }

  private pause(): void {
    if (this.timer !== null) clearInterval(this.timer);
    this.timer = null;
    this._streaming = false;
  }

  private tick(): void {
    const now = this.now();
    this.pos += (now - this.lastTick) * this._speed;
    this.lastTick = now;
    while (this.idx < this.samples.length && this.samples[this.idx]!.t - this.t0 <= this.pos) {
      this.emitSample(this.samples[this.idx]!);
      this.idx++;
    }
    if (this.ended) {
      if (this.loop) {
        this.seek(0);
      } else {
        this.pause();
        this.endedEmitter.emit();
      }
    }
  }

  /** Median sample interval → Hz (rounded). */
  private estimateRate(): number {
    const n = Math.min(this.samples.length - 1, 200);
    if (n < 1) return 0;
    const dts: number[] = [];
    for (let i = 1; i <= n; i++) dts.push(this.samples[i]!.t - this.samples[i - 1]!.t);
    dts.sort((a, b) => a - b);
    const median = dts[Math.floor(dts.length / 2)]!;
    return median > 0 ? Math.round(1000 / median) : 0;
  }
}
