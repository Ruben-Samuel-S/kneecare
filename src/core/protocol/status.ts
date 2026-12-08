import { z } from 'zod';
import { STATUS_MAX_BYTES } from './constants';
import type { DeviceStatus } from './types';

/** Wire schema of the Status JSON (docs/PROTOCOL.md §4). Unknown keys are ignored. */
const StatusWire = z.object({
  fw: z.string().min(1).max(32),
  bat: z.number().int().min(0).max(100),
  cal: z.union([z.literal(0), z.literal(1)]),
  hz: z.number().int().positive().max(1000),
  err: z.number().int().min(0),
});

export type StatusError = 'json' | 'schema' | 'length';
export type StatusResult = { ok: true; status: DeviceStatus } | { ok: false; error: StatusError };

const decoder = new TextDecoder();
const encoder = new TextEncoder();

/** Parse the Status characteristic (bytes or text). Never throws. */
export function parseStatus(input: string | DataView | Uint8Array): StatusResult {
  let text: string;
  if (typeof input === 'string') {
    text = input;
  } else {
    if (input.byteLength > STATUS_MAX_BYTES) return { ok: false, error: 'length' };
    text = decoder.decode(input);
  }

  let raw: unknown;
  try {
    raw = JSON.parse(text);
  } catch {
    return { ok: false, error: 'json' };
  }

  const parsed = StatusWire.safeParse(raw);
  if (!parsed.success) return { ok: false, error: 'schema' };
  const s = parsed.data;
  return {
    ok: true,
    status: {
      firmware: s.fw,
      battery: s.bat,
      calibrated: s.cal === 1,
      rateHz: s.hz,
      errorCode: s.err,
    },
  };
}

/** Encode a status as the device would send it (used by MockSource and tests). */
export function encodeStatus(s: DeviceStatus): Uint8Array {
  const json = JSON.stringify({
    fw: s.firmware,
    bat: Math.round(s.battery),
    cal: s.calibrated ? 1 : 0,
    hz: s.rateHz,
    err: s.errorCode,
  });
  const bytes = encoder.encode(json);
  if (bytes.byteLength > STATUS_MAX_BYTES) {
    throw new RangeError(`status JSON is ${bytes.byteLength} bytes, max ${STATUS_MAX_BYTES}`);
  }
  return bytes;
}
