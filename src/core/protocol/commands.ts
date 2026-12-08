import {
  CUE_MODE,
  CUE_TYPE,
  OPCODE,
  SUPPORTED_RATES,
  TARGET_LIMITS,
  type CueMode,
  type CueType,
  type SampleRate,
} from './constants';
import type { Targets } from './types';

/**
 * Control characteristic encoders (docs/PROTOCOL.md §3).
 * Encoders throw RangeError on values outside the protocol limits: that is a programming
 * error, because the UI validates input before it gets here.
 */

export function encodeStartStream(): Uint8Array {
  return Uint8Array.of(OPCODE.START_STREAM);
}

export function encodeStopStream(): Uint8Array {
  return Uint8Array.of(OPCODE.STOP_STREAM);
}

export function encodeCalibrateStanding(): Uint8Array {
  return Uint8Array.of(OPCODE.CALIBRATE_STANDING);
}

function checkRange(name: string, value: number, min: number, max: number): void {
  if (!Number.isFinite(value) || value < min || value > max) {
    throw new RangeError(`${name} must be between ${min} and ${max}, got ${value}`);
  }
}

const isCueMode = (v: number): v is CueMode => (Object.values(CUE_MODE) as number[]).includes(v);
const isCueType = (v: number): v is CueType => (Object.values(CUE_TYPE) as number[]).includes(v);
const isRate = (v: number): v is SampleRate => (SUPPORTED_RATES as readonly number[]).includes(v);

export function encodeSetTargets(t: Targets): Uint8Array {
  const L = TARGET_LIMITS;
  checkRange('swingMinDeg', t.swingMinDeg, L.swingMinDeg.min, L.swingMinDeg.max);
  checkRange('hyperLimitDeg', t.hyperLimitDeg, L.hyperLimitDeg.min, L.hyperLimitDeg.max);
  checkRange('intensity', t.intensity, L.intensity.min, L.intensity.max);
  if (!Number.isInteger(t.intensity)) throw new RangeError('intensity must be an integer');
  if (!isCueMode(t.cueMode)) throw new RangeError(`cueMode must be 0–3, got ${t.cueMode}`);

  const bytes = new Uint8Array(7);
  const v = new DataView(bytes.buffer);
  v.setUint8(0, OPCODE.SET_TARGETS);
  v.setInt16(1, Math.round(t.swingMinDeg * 100), true);
  v.setInt16(3, Math.round(t.hyperLimitDeg * 100), true);
  v.setUint8(5, t.cueMode);
  v.setUint8(6, t.intensity);
  return bytes;
}

export function encodeTestCue(cue: CueType): Uint8Array {
  if (!isCueType(cue)) throw new RangeError(`cue type must be 1 or 2, got ${String(cue)}`);
  return Uint8Array.of(OPCODE.TEST_CUE, cue);
}

export function encodeSetRate(hz: SampleRate): Uint8Array {
  if (!isRate(hz)) throw new RangeError(`rate must be 25, 50 or 100, got ${String(hz)}`);
  return Uint8Array.of(OPCODE.SET_RATE, hz);
}

/** Decoded Control command (used by MockSource and to check firmware logic). */
export type Command =
  | { type: 'START_STREAM' }
  | { type: 'STOP_STREAM' }
  | { type: 'CALIBRATE_STANDING' }
  | ({ type: 'SET_TARGETS' } & Targets)
  | { type: 'TEST_CUE'; cue: CueType }
  | { type: 'SET_RATE'; hz: SampleRate };

export type CommandError = 'length' | 'opcode' | 'value';
export type CommandResult = { ok: true; command: Command } | { ok: false; error: CommandError };

const EXPECTED_LENGTH: Record<number, number> = {
  [OPCODE.START_STREAM]: 1,
  [OPCODE.STOP_STREAM]: 1,
  [OPCODE.CALIBRATE_STANDING]: 1,
  [OPCODE.SET_TARGETS]: 7,
  [OPCODE.TEST_CUE]: 2,
  [OPCODE.SET_RATE]: 2,
};

/** Decode a Control write. Never throws. */
export function decodeCommand(bytes: Uint8Array): CommandResult {
  if (bytes.length === 0) return { ok: false, error: 'length' };
  const v = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  const op = v.getUint8(0);
  const expected = EXPECTED_LENGTH[op];
  if (expected === undefined) return { ok: false, error: 'opcode' };
  if (bytes.length !== expected) return { ok: false, error: 'length' };

  switch (op) {
    case OPCODE.START_STREAM:
      return { ok: true, command: { type: 'START_STREAM' } };
    case OPCODE.STOP_STREAM:
      return { ok: true, command: { type: 'STOP_STREAM' } };
    case OPCODE.CALIBRATE_STANDING:
      return { ok: true, command: { type: 'CALIBRATE_STANDING' } };
    case OPCODE.SET_TARGETS: {
      const swingMinDeg = v.getInt16(1, true) / 100;
      const hyperLimitDeg = v.getInt16(3, true) / 100;
      const cueMode = v.getUint8(5);
      const intensity = v.getUint8(6);
      const L = TARGET_LIMITS;
      const valid =
        swingMinDeg >= L.swingMinDeg.min &&
        swingMinDeg <= L.swingMinDeg.max &&
        hyperLimitDeg >= L.hyperLimitDeg.min &&
        hyperLimitDeg <= L.hyperLimitDeg.max &&
        intensity >= L.intensity.min &&
        intensity <= L.intensity.max;
      if (!valid || !isCueMode(cueMode)) return { ok: false, error: 'value' };
      return {
        ok: true,
        command: { type: 'SET_TARGETS', swingMinDeg, hyperLimitDeg, cueMode, intensity },
      };
    }
    case OPCODE.TEST_CUE: {
      const cue = v.getUint8(1);
      return isCueType(cue)
        ? { ok: true, command: { type: 'TEST_CUE', cue } }
        : { ok: false, error: 'value' };
    }
    case OPCODE.SET_RATE: {
      const hz = v.getUint8(1);
      return isRate(hz)
        ? { ok: true, command: { type: 'SET_RATE', hz } }
        : { ok: false, error: 'value' };
    }
    default:
      return { ok: false, error: 'opcode' };
  }
}

export const DEFAULT_TARGETS: Targets = {
  swingMinDeg: TARGET_LIMITS.swingMinDeg.default,
  hyperLimitDeg: TARGET_LIMITS.hyperLimitDeg.default,
  cueMode: CUE_MODE.VIBRATION,
  intensity: TARGET_LIMITS.intensity.default,
};
