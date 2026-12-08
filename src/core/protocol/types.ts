import type { CueMode, GaitPhase } from './constants';

/** One decoded data packet in engineering units. */
export interface Sample {
  /** Packet counter, wraps 65535 → 0. */
  seq: number;
  /** Device time, ms since boot. */
  t: number;
  /** Knee flexion (deg). Flexion +, hyperextension −. */
  knee: number;
  /** Thigh sagittal angle (deg). */
  thigh: number;
  /** Shank sagittal angle (deg). */
  shank: number;
  /** Shank sagittal angular velocity (deg/s). */
  gyro: number;
  phase: GaitPhase;
  /** Event bitmask (EVENT.*), reserved bits cleared. */
  events: number;
  /** Heel FSR 0–255 (0 if not fitted). */
  fsrHeel: number;
  /** Forefoot FSR 0–255 (0 if not fitted). */
  fsrFore: number;
  /** State bitmask (FLAG.*), reserved bits cleared. */
  flags: number;
  /** Battery 0–100 %. */
  battery: number;
}

export interface EventBits {
  heelStrike: boolean;
  toeOff: boolean;
  stiffKneeCue: boolean;
  hyperextensionCue: boolean;
}

export interface FlagBits {
  calibrated: boolean;
  fsrFitted: boolean;
  thighImuError: boolean;
  shankImuError: boolean;
  cueEnabled: boolean;
}

export type PacketError = 'length' | 'phase' | 'battery' | 'range';

export type ParseResult = { ok: true; sample: Sample } | { ok: false; error: PacketError };

/** Therapist targets sent with SET_TARGETS. */
export interface Targets {
  swingMinDeg: number;
  hyperLimitDeg: number;
  cueMode: CueMode;
  /** 1–3 */
  intensity: number;
}

/** Decoded Status characteristic. */
export interface DeviceStatus {
  firmware: string;
  battery: number;
  calibrated: boolean;
  rateHz: number;
  errorCode: number;
}
