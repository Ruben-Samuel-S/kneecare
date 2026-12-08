/**
 * Angle estimation (plan Section 6.1–6.2). The ESP32 runs the same maths at 100 Hz; the app
 * uses it for raw-IMU replays and to cross-check firmware output.
 */

export const DEFAULT_ALPHA = 0.98;
const RAD_TO_DEG = 180 / Math.PI;

/**
 * One complementary-filter step:
 * angle = α·(angle + gyro·dt) + (1 − α)·accAngle
 * The gyro integral tracks fast motion; the accelerometer angle removes drift.
 */
export function complementaryStep(
  prevAngleDeg: number,
  gyroDps: number,
  accAngleDeg: number,
  dtS: number,
  alpha = DEFAULT_ALPHA,
): number {
  return alpha * (prevAngleDeg + gyroDps * dtS) + (1 - alpha) * accAngleDeg;
}

/**
 * Sagittal tilt from the accelerometer (deg). `aForward` is the axis along the direction of
 * walking, `aVertical` the axis along the segment (gravity when standing upright).
 * Units cancel out, so g or m/s² both work.
 */
export function accelTiltDeg(aForward: number, aVertical: number): number {
  return Math.atan2(aForward, aVertical) * RAD_TO_DEG;
}

/** Stateful complementary filter. Starts from the first accelerometer angle. */
export class ComplementaryFilter {
  private angle: number | null = null;
  private readonly alpha: number;

  constructor(alpha = DEFAULT_ALPHA) {
    if (!(alpha >= 0 && alpha <= 1)) throw new RangeError(`alpha must be in [0, 1], got ${alpha}`);
    this.alpha = alpha;
  }

  update(gyroDps: number, accAngleDeg: number, dtS: number): number {
    this.angle =
      this.angle === null
        ? accAngleDeg
        : complementaryStep(this.angle, gyroDps, accAngleDeg, dtS, this.alpha);
    return this.angle;
  }

  get value(): number | null {
    return this.angle;
  }

  reset(angleDeg: number | null = null): void {
    this.angle = angleDeg;
  }
}

/** Filter whole arrays at a fixed sample interval. */
export function complementaryFilter(
  gyroDps: ArrayLike<number>,
  accAngleDeg: ArrayLike<number>,
  dtS: number,
  alpha = DEFAULT_ALPHA,
): Float64Array {
  const n = Math.min(gyroDps.length, accAngleDeg.length);
  const out = new Float64Array(n);
  const f = new ComplementaryFilter(alpha);
  for (let i = 0; i < n; i++) out[i] = f.update(gyroDps[i]!, accAngleDeg[i]!, dtS);
  return out;
}

/** Knee flexion (plan 6.2): thigh − shank − zeroOffset. Flexion +, hyperextension −. */
export function kneeAngle(thighDeg: number, shankDeg: number, zeroOffsetDeg = 0): number {
  return thighDeg - shankDeg - zeroOffsetDeg;
}

/** Standing zero: mean of thigh − shank while the person stands still. NaN if empty. */
export function standingZeroOffset(
  thighDeg: ArrayLike<number>,
  shankDeg: ArrayLike<number>,
): number {
  const n = Math.min(thighDeg.length, shankDeg.length);
  if (n === 0) return NaN;
  let s = 0;
  for (let i = 0; i < n; i++) s += thighDeg[i]! - shankDeg[i]!;
  return s / n;
}

/** First-order low-pass (exponential smoothing) with a cutoff in Hz. */
export class LowPass {
  private y: number | null = null;
  private readonly a: number;

  constructor(cutoffHz: number, sampleRateHz: number) {
    if (cutoffHz <= 0 || sampleRateHz <= 0) throw new RangeError('cutoff and rate must be > 0');
    const dt = 1 / sampleRateHz;
    const rc = 1 / (2 * Math.PI * cutoffHz);
    this.a = dt / (rc + dt);
  }

  update(x: number): number {
    this.y = this.y === null ? x : this.y + this.a * (x - this.y);
    return this.y;
  }

  reset(): void {
    this.y = null;
  }
}
