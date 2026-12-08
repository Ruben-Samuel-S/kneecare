import {
  SeqTracker,
  parsePacket,
  parseStatus,
  type DeviceStatus,
  type Sample,
  type StatusResult,
} from '@/core/protocol';
import type { ConnectionState, DataSource, SourceKind, SourceStats } from './DataSource';
import { Emitter, type Unsubscribe } from './Emitter';
import { RateMeter } from './RateMeter';

/** Shared plumbing for every DataSource: listeners, state, packet parsing and stats. */
export abstract class BaseSource implements DataSource {
  abstract readonly kind: SourceKind;

  protected readonly sampleEmitter = new Emitter<[Sample]>();
  protected readonly statusEmitter = new Emitter<[DeviceStatus]>();
  protected readonly stateEmitter = new Emitter<[ConnectionState, string | undefined]>();

  protected readonly seq = new SeqTracker();
  protected readonly rate: RateMeter;
  protected badPackets = 0;
  protected lastError: string | null = null;

  private _state: ConnectionState = 'disconnected';
  protected _streaming = false;
  protected _deviceName: string | null = null;
  protected _lastStatus: DeviceStatus | null = null;

  protected readonly now: () => number;

  protected constructor(now: () => number = () => performance.now()) {
    this.now = now;
    this.rate = new RateMeter(now);
  }

  abstract connect(): Promise<void>;
  abstract disconnect(): Promise<void>;
  abstract send(command: Uint8Array): Promise<void>;

  get state(): ConnectionState {
    return this._state;
  }
  get streaming(): boolean {
    return this._streaming;
  }
  get deviceName(): string | null {
    return this._deviceName;
  }
  get lastStatus(): DeviceStatus | null {
    return this._lastStatus;
  }

  onSample(listener: (sample: Sample) => void): Unsubscribe {
    return this.sampleEmitter.on(listener);
  }
  onStatus(listener: (status: DeviceStatus) => void): Unsubscribe {
    return this.statusEmitter.on(listener);
  }
  onStateChange(listener: (state: ConnectionState, error?: string) => void): Unsubscribe {
    return this.stateEmitter.on(listener);
  }

  getStats(): SourceStats {
    const s = this.seq.snapshot;
    return {
      packets: s.received - s.duplicates,
      dropped: s.dropped,
      duplicates: s.duplicates,
      badPackets: this.badPackets,
      rateHz: this.rate.hz,
      dropRate: this.seq.dropRate,
      lastError: this.lastError,
    };
  }

  /** Reset counters (e.g. at the start of a recording). */
  resetStats(): void {
    this.seq.reset();
    this.rate.reset();
    this.badPackets = 0;
    this.lastError = null;
  }

  protected setState(state: ConnectionState, error?: string): void {
    if (error) this.lastError = error;
    if (state === this._state && !error) return;
    this._state = state;
    this.stateEmitter.emit(state, error);
  }

  /** Parse a raw Data notification and emit it. Bad packets are counted, never thrown. */
  protected handlePacket(view: DataView): void {
    const result = parsePacket(view);
    if (!result.ok) {
      this.badPackets++;
      this.lastError = `bad packet: ${result.error}`;
      return;
    }
    this.emitSample(result.sample);
  }

  /** Track and emit an already-decoded sample (duplicates are dropped). */
  protected emitSample(sample: Sample): void {
    const before = this.seq.duplicates;
    this.seq.push(sample.seq);
    if (this.seq.duplicates !== before) return;
    this.rate.tick();
    this.sampleEmitter.emit(sample);
  }

  /** Parse a raw Status value and emit it. */
  protected handleStatus(input: DataView | Uint8Array | string): StatusResult {
    const result = parseStatus(input);
    if (result.ok) this.emitStatus(result.status);
    else this.lastError = `bad status: ${result.error}`;
    return result;
  }

  protected emitStatus(status: DeviceStatus): void {
    this._lastStatus = status;
    this.statusEmitter.emit(status);
  }
}
