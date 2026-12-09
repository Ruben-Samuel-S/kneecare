import { FLAG } from '@/core/protocol';

/**
 * Checks behind the calibration wizard (plan 3.3). Pure functions over plain arrays, so the
 * same logic runs on BLE and demo data and is unit-tested with synthetic signals.
 */

/** A segment "moves" when its angle spans at least this much (deg) in the check window. */
export const SENSOR_MIN_RANGE_DEG = 8;
/** Stand-still limit on the shank gyro (deg/s); above it the 3 s hold restarts. */
export const STILL_MAX_GYRO_DPS = 30;
/** How long to stand still (ms); matches the brace's CALIBRATE_STANDING average. */
export const STAND_STILL_MS = 3000;
/** After calibrating, standing knee angle must be within this of 0° (deg). */
export const ZERO_TOLERANCE_DEG = 3;
/** Bend check: the knee must pass this angle (deg)... */
export const BEND_TARGET_DEG = 60;
/** ...without a sample-to-sample jump larger than this (deg), i.e. smoothly. */
export const BEND_MAX_JUMP_DEG = 12;

function range(values: ArrayLike<number>, n = values.length): number {
  if (n <= 0) return 0;
  let lo = Infinity;
  let hi = -Infinity;
  for (let i = 0; i < n; i++) {
    const v = values[i]!;
    if (v < lo) lo = v;
    if (v > hi) hi = v;
  }
  return hi - lo;
}

export interface ImuCheck {
  /** Angle span in the window (deg). */
  rangeDeg: number;
  /** The brace flagged this IMU as faulty in any sample. */
  error: boolean;
  ok: boolean;
}

export interface SensorCheckResult {
  thigh: ImuCheck;
  shank: ImuCheck;
  ok: boolean;
}

/** Step 1: both segment angles move and neither IMU reports an error. */
export function sensorCheck(
  thigh: ArrayLike<number>,
  shank: ArrayLike<number>,
  flags: ArrayLike<number>,
  n = Math.min(thigh.length, shank.length, flags.length),
  minRangeDeg = SENSOR_MIN_RANGE_DEG,
): SensorCheckResult {
  let anyFlags = 0;
  for (let i = 0; i < n; i++) anyFlags |= flags[i]!;
  const imu = (values: ArrayLike<number>, errorBit: number): ImuCheck => {
    const rangeDeg = range(values, n);
    const error = (anyFlags & errorBit) !== 0;
    return { rangeDeg, error, ok: !error && rangeDeg >= minRangeDeg };
  };
  const t = imu(thigh, FLAG.THIGH_IMU_ERROR);
  const s = imu(shank, FLAG.SHANK_IMU_ERROR);
  return { thigh: t, shank: s, ok: t.ok && s.ok };
}

/** Step 2: largest |gyro| in the window; still when under the limit. */
export function stillness(
  gyro: ArrayLike<number>,
  n = gyro.length,
  maxDps = STILL_MAX_GYRO_DPS,
): { peakDps: number; still: boolean } {
  let peak = 0;
  for (let i = 0; i < n; i++) peak = Math.max(peak, Math.abs(gyro[i]!));
  return { peakDps: peak, still: peak <= maxDps };
}

/** Step 2 result: mean standing knee angle after calibration, and whether it reads ~0°. */
export function zeroCheck(
  knee: ArrayLike<number>,
  n = knee.length,
  toleranceDeg = ZERO_TOLERANCE_DEG,
): { meanDeg: number; ok: boolean } {
  if (n <= 0) return { meanDeg: NaN, ok: false };
  let sum = 0;
  for (let i = 0; i < n; i++) sum += knee[i]!;
  const meanDeg = sum / n;
  return { meanDeg, ok: Math.abs(meanDeg) <= toleranceDeg };
}

export type BendState = 'waiting' | 'pass' | 'fail';

export interface BendCheckResult {
  state: BendState;
  peakDeg: number;
  /** Largest sample-to-sample change (deg). */
  maxJumpDeg: number;
}

/**
 * Step 3: the knee should rise smoothly past 60°. 'fail' as soon as a jump is too big
 * (sensor glitch or slipping strap), 'pass' once the target is reached smoothly.
 */
export function bendCheck(
  knee: ArrayLike<number>,
  n = knee.length,
  targetDeg = BEND_TARGET_DEG,
  maxJumpDeg = BEND_MAX_JUMP_DEG,
): BendCheckResult {
  let peak = n > 0 ? knee[0]! : NaN;
  let jump = 0;
  for (let i = 1; i < n; i++) {
    peak = Math.max(peak, knee[i]!);
    jump = Math.max(jump, Math.abs(knee[i]! - knee[i - 1]!));
  }
  const state: BendState =
    jump > maxJumpDeg ? 'fail' : n > 0 && peak >= targetDeg ? 'pass' : 'waiting';
  return { state, peakDeg: peak, maxJumpDeg: jump };
}
