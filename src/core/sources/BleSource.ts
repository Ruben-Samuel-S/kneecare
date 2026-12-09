import {
  CONTROL_CHAR_UUID,
  DATA_CHAR_UUID,
  DEVICE_NAME_PREFIX,
  OPCODE,
  SERVICE_UUID,
  STATUS_CHAR_UUID,
  decodeCommand,
  encodeStartStream,
} from '@/core/protocol';
import { BaseSource } from './BaseSource';
import {
  getBluetooth,
  type BleCharacteristicLike,
  type BleDeviceLike,
  type BleServerLike,
  type BluetoothLike,
} from './webBluetooth';

export interface BleSourceOptions {
  /** Defaults to `navigator.bluetooth`. */
  bluetooth?: BluetoothLike | null;
  now?: () => number;
  /** Wait before each reconnect try (ms). Its length is the number of tries (default 3). */
  reconnectDelaysMs?: readonly number[];
}

/** Waits before reconnect tries 1, 2 and 3. */
export const RECONNECT_DELAYS_MS = [500, 1500, 3000] as const;

/** The user closed the device chooser: not an error worth showing. */
export class BleCancelledError extends Error {
  constructor() {
    super('No brace selected');
    this.name = 'BleCancelledError';
  }
}

export function isBleCancel(err: unknown): boolean {
  return (
    err instanceof BleCancelledError ||
    (err instanceof Error && err.name === 'NotFoundError' && /cancel/i.test(err.message))
  );
}

const message = (err: unknown) => (err instanceof Error ? err.message : String(err));

/**
 * The brace over Web Bluetooth (plan 5.1). Data notifications go through the shared packet
 * parser (bad packets counted, never thrown); Status is read once and then followed by
 * notifications; Control writes are queued, one GATT operation at a time.
 *
 * When the link drops on its own it reconnects up to 3 times, then restarts the stream and
 * re-sends the last targets. If every try fails the state becomes 'error'; calling
 * `connect()` again reuses the same device without the chooser.
 */
export class BleSource extends BaseSource {
  readonly kind = 'ble' as const;

  private readonly bluetooth: BluetoothLike | null;
  private readonly delays: readonly number[];
  private device: BleDeviceLike | null = null;
  private server: BleServerLike | null = null;
  private data: BleCharacteristicLike | null = null;
  private control: BleCharacteristicLike | null = null;
  private status: BleCharacteristicLike | null = null;
  private userDisconnect = false;
  private reconnecting = false;
  private lastTargets: Uint8Array | null = null;
  private writeChain: Promise<void> = Promise.resolve();

  constructor(opts: BleSourceOptions = {}) {
    super(opts.now);
    this.bluetooth =
      opts.bluetooth === undefined ? getBluetooth(globalThis.navigator) : opts.bluetooth;
    this.delays = opts.reconnectDelaysMs ?? RECONNECT_DELAYS_MS;
  }

  /**
   * Show the browser's device chooser (needs a user gesture: call it first thing in a click
   * handler). Lists braces advertising the service or named SKO-Brace-….
   */
  async requestDevice(): Promise<void> {
    if (!this.bluetooth) throw new Error('Web Bluetooth is not available in this browser');
    try {
      this.device = await this.bluetooth.requestDevice({
        filters: [{ services: [SERVICE_UUID] }, { namePrefix: DEVICE_NAME_PREFIX }],
        optionalServices: [SERVICE_UUID],
      });
    } catch (err) {
      if (isBleCancel(err) || (err instanceof Error && err.name === 'NotFoundError')) {
        throw new BleCancelledError();
      }
      throw err;
    }
    this._deviceName = this.device.name ?? DEVICE_NAME_PREFIX + '????';
  }

  async connect(): Promise<void> {
    if (this.state === 'connected') return;
    this.userDisconnect = false;
    this.setState('connecting');
    try {
      if (!this.device) await this.requestDevice();
      this.device!.removeEventListener('gattserverdisconnected', this.onGattDisconnected);
      this.device!.addEventListener('gattserverdisconnected', this.onGattDisconnected);
      await this.openGatt();
    } catch (err) {
      this.closeGatt();
      if (err instanceof BleCancelledError) this.setState('disconnected');
      else this.setState('error', message(err));
      throw err;
    }
    this.setState('connected');
  }

  async disconnect(): Promise<void> {
    this.userDisconnect = true;
    this._streaming = false;
    this.device?.removeEventListener('gattserverdisconnected', this.onGattDisconnected);
    const server = this.server;
    this.closeGatt();
    if (server?.connected) server.disconnect();
    this.setState('disconnected');
  }

  async send(command: Uint8Array): Promise<void> {
    const decoded = decodeCommand(command);
    if (!decoded.ok) throw new Error(`Invalid command (${decoded.error})`);
    if (this.state !== 'connected' || !this.control) throw new Error('Brace is not connected');
    await this.write(command);
    switch (command[0]) {
      case OPCODE.START_STREAM:
        if (!this._streaming) this.rate.reset();
        this._streaming = true;
        break;
      case OPCODE.STOP_STREAM:
        this._streaming = false;
        break;
      case OPCODE.SET_TARGETS:
        this.lastTargets = command.slice();
        break;
    }
  }

  // ── GATT ──────────────────────────────────────────────────────────────────────────

  private async openGatt(): Promise<void> {
    const gatt = this.device?.gatt;
    if (!gatt) throw new Error('This device has no GATT server');
    const server = await gatt.connect();
    this.server = server;
    const service = await server.getPrimaryService(SERVICE_UUID);
    // One GATT operation at a time: many stacks reject overlapping requests.
    const data = await service.getCharacteristic(DATA_CHAR_UUID);
    const control = await service.getCharacteristic(CONTROL_CHAR_UUID);
    const status = await service.getCharacteristic(STATUS_CHAR_UUID);

    data.addEventListener('characteristicvaluechanged', this.onData);
    await data.startNotifications();
    status.addEventListener('characteristicvaluechanged', this.onStatusValue);
    try {
      this.handleStatus(await status.readValue());
    } catch {
      // Status arrives with the next notification anyway.
    }
    await status.startNotifications();

    this.data = data;
    this.control = control;
    this.status = status;
    this.seq.resync(); // a reconnect may skip packets: don't count the gap as one big drop
  }

  private closeGatt(): void {
    this.data?.removeEventListener('characteristicvaluechanged', this.onData);
    this.status?.removeEventListener('characteristicvaluechanged', this.onStatusValue);
    this.data = null;
    this.control = null;
    this.status = null;
    this.server = null;
  }

  private write(bytes: Uint8Array): Promise<void> {
    const run = async () => {
      const c = this.control;
      if (!c) throw new Error('Brace is not connected');
      if (c.writeValueWithResponse) await c.writeValueWithResponse(bytes);
      else if (c.writeValue) await c.writeValue(bytes);
      else throw new Error('Control characteristic is not writable');
    };
    const p = this.writeChain.then(run, run);
    this.writeChain = p.catch(() => undefined);
    return p;
  }

  private readonly onData = (): void => {
    const v = this.data?.value;
    if (v) this.handlePacket(v);
  };

  private readonly onStatusValue = (): void => {
    const v = this.status?.value;
    if (v) this.handleStatus(v);
  };

  private readonly onGattDisconnected = (): void => {
    this.closeGatt();
    if (this.userDisconnect || this.reconnecting) return;
    void this.reconnectLoop();
  };

  private async reconnectLoop(): Promise<void> {
    this.reconnecting = true;
    const wasStreaming = this._streaming;
    this.setState('reconnecting', 'Bluetooth link lost');
    let lastErr = 'Bluetooth link lost';
    for (const delay of this.delays) {
      await new Promise((r) => setTimeout(r, delay));
      if (this.userDisconnect) break;
      try {
        await this.openGatt();
        this.reconnecting = false;
        this.setState('connected');
        // The brace may have rebooted: restore its targets and the stream.
        if (this.lastTargets) await this.write(this.lastTargets);
        if (wasStreaming) await this.write(encodeStartStream());
        return;
      } catch (err) {
        this.closeGatt();
        lastErr = message(err);
      }
    }
    this.reconnecting = false;
    if (this.userDisconnect) return;
    this._streaming = false;
    this.setState('error', `Could not reconnect after ${this.delays.length} tries (${lastErr})`);
  }
}
