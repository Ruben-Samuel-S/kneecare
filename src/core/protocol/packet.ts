import {
  ANGLE_LIMIT_DEG,
  ANGLE_SCALE,
  EVENT,
  EVENT_MASK,
  FLAG,
  FLAG_MASK,
  GYRO_SCALE,
  OFFSET,
  PACKET_LENGTH,
  type GaitPhase,
} from './constants';
import type { EventBits, FlagBits, ParseResult, Sample } from './types';

/**
 * Decode one 20-byte data packet. Never throws: malformed packets return
 * `{ ok: false, error }` so the caller can count them (docs/PROTOCOL.md §2.4).
 */
export function parsePacket(view: DataView): ParseResult {
  if (view.byteLength !== PACKET_LENGTH) return { ok: false, error: 'length' };

  const phase = view.getUint8(OFFSET.phase);
  if (phase > 2) return { ok: false, error: 'phase' };

  const battery = view.getUint8(OFFSET.battery);
  if (battery > 100) return { ok: false, error: 'battery' };

  const knee = view.getInt16(OFFSET.knee, true) / ANGLE_SCALE;
  const thigh = view.getInt16(OFFSET.thigh, true) / ANGLE_SCALE;
  const shank = view.getInt16(OFFSET.shank, true) / ANGLE_SCALE;
  if (
    Math.abs(knee) > ANGLE_LIMIT_DEG ||
    Math.abs(thigh) > ANGLE_LIMIT_DEG ||
    Math.abs(shank) > ANGLE_LIMIT_DEG
  ) {
    return { ok: false, error: 'range' };
  }

  return {
    ok: true,
    sample: {
      seq: view.getUint16(OFFSET.seq, true),
      t: view.getUint32(OFFSET.tMs, true),
      knee,
      thigh,
      shank,
      gyro: view.getInt16(OFFSET.gyro, true) / GYRO_SCALE,
      phase: phase as GaitPhase,
      events: view.getUint8(OFFSET.events) & EVENT_MASK,
      fsrHeel: view.getUint8(OFFSET.fsrHeel),
      fsrFore: view.getUint8(OFFSET.fsrFore),
      flags: view.getUint8(OFFSET.flags) & FLAG_MASK,
      battery,
    },
  };
}

/** Convenience wrapper for byte arrays (keeps the view's offset correct). */
export function parsePacketBytes(bytes: Uint8Array): ParseResult {
  return parsePacket(new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength));
}

const clamp = (v: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, v));
const i16 = (v: number) => clamp(Math.round(v), -32768, 32767);
const u8 = (v: number) => clamp(Math.round(v), 0, 255);

/**
 * Encode a sample into a 20-byte packet (rounding, clamped to the field range).
 * Used by MockSource, the recorder (raw chunks) and tests.
 */
export function encodePacket(s: Sample, target?: Uint8Array): Uint8Array {
  const bytes = target ?? new Uint8Array(PACKET_LENGTH);
  const v = new DataView(bytes.buffer, bytes.byteOffset, PACKET_LENGTH);
  v.setUint16(OFFSET.seq, s.seq & 0xffff, true);
  v.setUint32(OFFSET.tMs, Math.max(0, Math.round(s.t)) >>> 0, true);
  v.setInt16(OFFSET.knee, i16(s.knee * ANGLE_SCALE), true);
  v.setInt16(OFFSET.thigh, i16(s.thigh * ANGLE_SCALE), true);
  v.setInt16(OFFSET.shank, i16(s.shank * ANGLE_SCALE), true);
  v.setInt16(OFFSET.gyro, i16(s.gyro * GYRO_SCALE), true);
  v.setUint8(OFFSET.phase, s.phase);
  v.setUint8(OFFSET.events, s.events & EVENT_MASK);
  v.setUint8(OFFSET.fsrHeel, u8(s.fsrHeel));
  v.setUint8(OFFSET.fsrFore, u8(s.fsrFore));
  v.setUint8(OFFSET.flags, s.flags & FLAG_MASK);
  v.setUint8(OFFSET.battery, clamp(Math.round(s.battery), 0, 100));
  return bytes;
}

export function decodeEvents(events: number): EventBits {
  return {
    heelStrike: (events & EVENT.HEEL_STRIKE) !== 0,
    toeOff: (events & EVENT.TOE_OFF) !== 0,
    stiffKneeCue: (events & EVENT.STIFF_KNEE_CUE) !== 0,
    hyperextensionCue: (events & EVENT.HYPEREXTENSION_CUE) !== 0,
  };
}

export function decodeFlags(flags: number): FlagBits {
  return {
    calibrated: (flags & FLAG.CALIBRATED) !== 0,
    fsrFitted: (flags & FLAG.FSR_FITTED) !== 0,
    thighImuError: (flags & FLAG.THIGH_IMU_ERROR) !== 0,
    shankImuError: (flags & FLAG.SHANK_IMU_ERROR) !== 0,
    cueEnabled: (flags & FLAG.CUE_ENABLED) !== 0,
  };
}

/** True if `bit` (EVENT.* or FLAG.*) is set in `mask`. */
export function hasBit(mask: number, bit: number): boolean {
  return (mask & bit) !== 0;
}
