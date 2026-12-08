/** BLE protocol v2.0 constants. Source of truth: docs/PROTOCOL.md. */

export const PROTOCOL_VERSION = '2.0';

export const SERVICE_UUID = '6e400001-b5a3-f393-e0a9-e50e24dcca9e';
export const CONTROL_CHAR_UUID = '6e400002-b5a3-f393-e0a9-e50e24dcca9e';
export const DATA_CHAR_UUID = '6e400003-b5a3-f393-e0a9-e50e24dcca9e';
export const STATUS_CHAR_UUID = '6e400004-b5a3-f393-e0a9-e50e24dcca9e';

export const DEVICE_NAME_PREFIX = 'SKO-Brace-';

/** Data packet length in bytes. */
export const PACKET_LENGTH = 20;
/** Status JSON maximum length in bytes. */
export const STATUS_MAX_BYTES = 100;

/** Byte offsets inside the 20-byte data packet. */
export const OFFSET = {
  seq: 0,
  tMs: 2,
  knee: 6,
  thigh: 8,
  shank: 10,
  gyro: 12,
  phase: 14,
  events: 15,
  fsrHeel: 16,
  fsrFore: 17,
  flags: 18,
  battery: 19,
} as const;

/** Wire scale: angles in 0.01 deg, gyro in 0.1 deg/s. */
export const ANGLE_SCALE = 100;
export const GYRO_SCALE = 10;

/** Plausible segment/knee angle range (deg). Packets outside are rejected. */
export const ANGLE_LIMIT_DEG = 180;

export const PHASE = {
  UNKNOWN: 0,
  STANCE: 1,
  SWING: 2,
} as const;
export type GaitPhase = (typeof PHASE)[keyof typeof PHASE];

export const EVENT = {
  HEEL_STRIKE: 0x01,
  TOE_OFF: 0x02,
  STIFF_KNEE_CUE: 0x04,
  HYPEREXTENSION_CUE: 0x08,
} as const;
/** Defined event bits; reserved bits are masked off on receive. */
export const EVENT_MASK = 0x0f;

export const FLAG = {
  CALIBRATED: 0x01,
  FSR_FITTED: 0x02,
  THIGH_IMU_ERROR: 0x04,
  SHANK_IMU_ERROR: 0x08,
  CUE_ENABLED: 0x10,
} as const;
/** Defined flag bits; reserved bits are masked off on receive. */
export const FLAG_MASK = 0x1f;

export const OPCODE = {
  START_STREAM: 0x01,
  STOP_STREAM: 0x02,
  CALIBRATE_STANDING: 0x10,
  SET_TARGETS: 0x20,
  TEST_CUE: 0x30,
  SET_RATE: 0x40,
} as const;
export type Opcode = (typeof OPCODE)[keyof typeof OPCODE];

export const CUE_MODE = {
  OFF: 0,
  VIBRATION: 1,
  AUDIO: 2,
  BOTH: 3,
} as const;
export type CueMode = (typeof CUE_MODE)[keyof typeof CUE_MODE];

export const CUE_TYPE = {
  VIBRATION: 1,
  AUDIO: 2,
} as const;
export type CueType = (typeof CUE_TYPE)[keyof typeof CUE_TYPE];

export const SUPPORTED_RATES = [25, 50, 100] as const;
export type SampleRate = (typeof SUPPORTED_RATES)[number];
export const DEFAULT_RATE_HZ: SampleRate = 50;

/** Therapist target limits (plan Section 3.2). */
export const TARGET_LIMITS = {
  swingMinDeg: { min: 20, max: 70, default: 40 },
  hyperLimitDeg: { min: -10, max: 5, default: 0 },
  intensity: { min: 1, max: 3, default: 2 },
} as const;
