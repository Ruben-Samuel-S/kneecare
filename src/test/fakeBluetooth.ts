import {
  CONTROL_CHAR_UUID,
  DATA_CHAR_UUID,
  SERVICE_UUID,
  STATUS_CHAR_UUID,
  encodePacket,
  encodeStatus,
  type DeviceStatus,
  type Sample,
} from '@/core/protocol';
import type {
  BleCharacteristicLike,
  BleDeviceLike,
  BleRequestOptions,
  BleServerLike,
  BleServiceLike,
  BluetoothLike,
} from '@/core/sources';

type Listener = () => void;

export class FakeCharacteristic implements BleCharacteristicLike {
  value: DataView | null = null;
  notifying = false;
  readonly writes: Uint8Array[] = [];
  readValueImpl: (() => Promise<DataView>) | null = null;
  writeImpl: ((v: Uint8Array) => Promise<void>) | null = null;
  private listeners = new Set<Listener>();
  readonly uuid: string;

  constructor(uuid: string) {
    this.uuid = uuid;
  }

  async startNotifications() {
    this.notifying = true;
  }
  async readValue() {
    if (this.readValueImpl) return this.readValueImpl();
    if (!this.value) throw new Error('nothing to read');
    return this.value;
  }
  async writeValueWithResponse(v: Uint8Array) {
    if (this.writeImpl) await this.writeImpl(v);
    this.writes.push(v.slice());
  }
  addEventListener(_t: 'characteristicvaluechanged', l: Listener) {
    this.listeners.add(l);
  }
  removeEventListener(_t: 'characteristicvaluechanged', l: Listener) {
    this.listeners.delete(l);
  }
  get listenerCount() {
    return this.listeners.size;
  }
  /** The brace notifies a new value. */
  emit(bytes: Uint8Array) {
    this.value = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
    if (!this.notifying) return;
    for (const l of [...this.listeners]) l();
  }
}

export class FakeBrace implements BleDeviceLike, BleServerLike, BleServiceLike {
  readonly id = 'fake-1';
  readonly gatt = this;
  connected = false;
  /** Make the next N gatt.connect() calls fail. */
  failConnects = 0;
  connectCalls = 0;
  readonly data = new FakeCharacteristic(DATA_CHAR_UUID);
  readonly control = new FakeCharacteristic(CONTROL_CHAR_UUID);
  readonly status = new FakeCharacteristic(STATUS_CHAR_UUID);
  private disconnectListeners = new Set<Listener>();
  readonly name: string;

  constructor(name = 'SKO-Brace-1A2B') {
    this.name = name;
    this.status.value = toView(
      encodeStatus({ firmware: '1.2.3', battery: 64, calibrated: true, rateHz: 50, errorCode: 0 }),
    );
  }

  // device
  addEventListener(_t: 'gattserverdisconnected', l: Listener) {
    this.disconnectListeners.add(l);
  }
  removeEventListener(_t: 'gattserverdisconnected', l: Listener) {
    this.disconnectListeners.delete(l);
  }
  // server
  async connect() {
    this.connectCalls++;
    if (this.failConnects > 0) {
      this.failConnects--;
      throw new Error('GATT connect failed');
    }
    this.connected = true;
    return this;
  }
  disconnect() {
    this.dropLink();
  }
  async getPrimaryService(uuid: string) {
    if (uuid !== SERVICE_UUID) throw new Error('no such service');
    return this;
  }
  // service
  async getCharacteristic(uuid: string) {
    const c = [this.data, this.control, this.status].find((x) => x.uuid === uuid);
    if (!c) throw new Error('no such characteristic');
    return c;
  }

  /** The link drops (out of range, power off): fires gattserverdisconnected. */
  dropLink() {
    if (!this.connected) return;
    this.connected = false;
    this.data.notifying = false;
    this.status.notifying = false;
    for (const l of [...this.disconnectListeners]) l();
  }

  sendSample(s: Sample) {
    this.data.emit(encodePacket(s));
  }
  sendStatus(s: DeviceStatus) {
    this.status.emit(encodeStatus(s));
  }
}

const toView = (b: Uint8Array) => new DataView(b.buffer, b.byteOffset, b.byteLength);

export class FakeBluetooth implements BluetoothLike {
  lastOptions: BleRequestOptions | null = null;
  /** Error to throw from requestDevice (e.g. the user cancelled). */
  error: Error | null = null;
  readonly brace: FakeBrace;
  constructor(brace = new FakeBrace()) {
    this.brace = brace;
  }
  async requestDevice(options: BleRequestOptions) {
    this.lastOptions = options;
    if (this.error) throw this.error;
    return this.brace;
  }
}

/** DOMException-like error Chrome throws when the chooser is closed. */
export function chooserCancelled(): Error {
  const e = new Error('User cancelled the requestDevice() chooser.');
  e.name = 'NotFoundError';
  return e;
}

/** A plausible sample (overrides merged in). */
export function sample(seq: number, over: Partial<Sample> = {}): Sample {
  return {
    seq,
    t: 1000 + seq * 20,
    knee: 10,
    thigh: 15,
    shank: 5,
    gyro: 0,
    phase: 1,
    events: 0,
    fsrHeel: 0,
    fsrFore: 0,
    flags: 1,
    battery: 80,
    ...over,
  };
}
