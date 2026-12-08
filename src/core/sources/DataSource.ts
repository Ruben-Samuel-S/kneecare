import type { DeviceStatus, Sample } from '@/core/protocol';
import type { Unsubscribe } from './Emitter';

export type SourceKind = 'ble' | 'demo' | 'replay';

export type ConnectionState =
  'disconnected' | 'connecting' | 'connected' | 'reconnecting' | 'error';

export interface SourceStats {
  /** Good packets/samples received. */
  packets: number;
  /** Packets missing from seq gaps. */
  dropped: number;
  duplicates: number;
  /** Packets the parser rejected. */
  badPackets: number;
  /** Measured packet rate (Hz), 0 when nothing arrives. */
  rateHz: number;
  /** dropped / expected, 0–1. */
  dropRate: number;
  lastError: string | null;
}

/**
 * Everything the app needs from a sample source (plan Section 4.2). BleSource, MockSource and
 * ReplaySource implement it, so the live screen, recorder and analysis never know which one
 * is behind them.
 *
 * Lifecycle: connect() → send(encodeStartStream()) → samples flow → send(encodeStopStream())
 * → disconnect(). Commands are the raw Control bytes from core/protocol/commands.
 */
export interface DataSource {
  readonly kind: SourceKind;
  readonly state: ConnectionState;
  /** True between START_STREAM and STOP_STREAM. */
  readonly streaming: boolean;
  readonly deviceName: string | null;
  readonly lastStatus: DeviceStatus | null;

  connect(): Promise<void>;
  disconnect(): Promise<void>;
  /** Write a Control command (rejects if not connected or the bytes are invalid). */
  send(command: Uint8Array): Promise<void>;

  onSample(listener: (sample: Sample) => void): Unsubscribe;
  onStatus(listener: (status: DeviceStatus) => void): Unsubscribe;
  onStateChange(listener: (state: ConnectionState, error?: string) => void): Unsubscribe;

  getStats(): SourceStats;
}
