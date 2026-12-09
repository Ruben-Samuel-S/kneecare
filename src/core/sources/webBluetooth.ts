/**
 * The slice of the Web Bluetooth API that BleSource uses. Declared here (instead of a global
 * type package) so tests can pass a fake brace, and so core never touches `navigator` itself.
 */

export interface BleCharacteristicLike {
  readonly value?: DataView | null;
  startNotifications(): Promise<unknown>;
  stopNotifications?(): Promise<unknown>;
  readValue(): Promise<DataView>;
  writeValueWithResponse?(value: Uint8Array): Promise<void>;
  writeValue?(value: Uint8Array): Promise<void>;
  addEventListener(type: 'characteristicvaluechanged', listener: () => void): void;
  removeEventListener(type: 'characteristicvaluechanged', listener: () => void): void;
}

export interface BleServiceLike {
  getCharacteristic(uuid: string): Promise<BleCharacteristicLike>;
}

/** BluetoothRemoteGATTServer: `connect()` resolves to the server itself. */
export interface BleServerLike {
  readonly connected: boolean;
  connect(): Promise<BleServerLike>;
  disconnect(): void;
  getPrimaryService(uuid: string): Promise<BleServiceLike>;
}

export interface BleDeviceLike {
  readonly id: string;
  readonly name?: string | null;
  readonly gatt?: BleServerLike | null;
  addEventListener(type: 'gattserverdisconnected', listener: () => void): void;
  removeEventListener(type: 'gattserverdisconnected', listener: () => void): void;
}

export interface BleRequestOptions {
  filters: ({ services: string[] } | { namePrefix: string })[];
  optionalServices: string[];
}

export interface BluetoothLike {
  requestDevice(options: BleRequestOptions): Promise<BleDeviceLike>;
}

/** `navigator.bluetooth`, or null outside Chromium (pass `globalThis.navigator`). */
export function getBluetooth(nav: unknown): BluetoothLike | null {
  if (typeof nav !== 'object' || nav === null || !('bluetooth' in nav)) return null;
  const bt = (nav as { bluetooth?: unknown }).bluetooth;
  return typeof bt === 'object' && bt !== null && 'requestDevice' in bt
    ? (bt as BluetoothLike)
    : null;
}
