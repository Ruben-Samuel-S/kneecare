import {
  DEFAULT_RATE_HZ,
  DEFAULT_TARGETS,
  EVENT,
  FLAG,
  PHASE,
  type GaitPhase,
  type Sample,
  type SampleRate,
  type Targets,
} from '@/core/protocol';
import { Prng } from './prng';

/**
 * Synthetic gait for Demo mode and tests. Emulates what the brace firmware sends:
 * knee/thigh/shank angles, shank gyro, phase, gait events, cue events, flags and battery.
 *
 * Model: knee and thigh angles are keyframed over one gait cycle (0 = heel strike) and
 * joined with a periodic cubic Hermite curve. shank = thigh − knee, and the shank gyro is the
 * analytic derivative of that, plus short impact transients at heel strike and toe-off, plus
 * noise. That gives the classic shank-gyro shape: a big positive peak in mid-swing and
 * negative minima at toe-off and heel strike (plan Section 6.3).
 */

export type GaitPattern = 'normal' | 'stiff-knee' | 'hyperextension' | 'mixed';
export type StrideKind = Exclude<GaitPattern, 'mixed'>;
export type Activity = 'walking' | 'standing' | 'bending';

export const GAIT_PATTERNS: readonly GaitPattern[] = [
  'normal',
  'stiff-knee',
  'hyperextension',
  'mixed',
];

type Keyframes = ReadonlyArray<readonly [phase: number, deg: number]>;

/** Periodic cubic Hermite curve through keyframes on [0, 1). */
export class PeriodicCurve {
  private readonly xs: number[];
  private readonly ys: number[];
  private readonly ms: number[];

  constructor(points: Keyframes) {
    if (points.length < 3) throw new RangeError('need at least 3 keyframes');
    this.xs = points.map((p) => p[0]);
    this.ys = points.map((p) => p[1]);
    const n = points.length;
    this.ms = this.xs.map((_, i) => {
      const prev = (i - 1 + n) % n;
      const next = (i + 1) % n;
      const x0 = this.xs[prev]! - (i === 0 ? 1 : 0);
      const x1 = this.xs[next]! + (i === n - 1 ? 1 : 0);
      return (this.ys[next]! - this.ys[prev]!) / (x1 - x0);
    });
  }

  private segment(p: number): { i: number; j: number; h: number; s: number } {
    const n = this.xs.length;
    const x = p - Math.floor(p);
    let i = n - 1;
    for (let k = 0; k < n - 1; k++) {
      if (x < this.xs[k + 1]!) {
        i = k;
        break;
      }
    }
    const j = (i + 1) % n;
    const x0 = this.xs[i]!;
    const x1 = j === 0 ? this.xs[0]! + 1 : this.xs[j]!;
    const xr = x < x0 ? x + 1 : x;
    const h = x1 - x0;
    return { i, j, h, s: (xr - x0) / h };
  }

  value(p: number): number {
    const { i, j, h, s } = this.segment(p);
    const s2 = s * s;
    const s3 = s2 * s;
    return (
      (2 * s3 - 3 * s2 + 1) * this.ys[i]! +
      (s3 - 2 * s2 + s) * h * this.ms[i]! +
      (-2 * s3 + 3 * s2) * this.ys[j]! +
      (s3 - s2) * h * this.ms[j]!
    );
  }

  /** d(value)/d(phase). Divide by stride time (s) to get deg/s. */
  slope(p: number): number {
    const { i, j, h, s } = this.segment(p);
    const s2 = s * s;
    return (
      ((6 * s2 - 6 * s) * this.ys[i]! +
        (3 * s2 - 4 * s + 1) * h * this.ms[i]! +
        (-6 * s2 + 6 * s) * this.ys[j]! +
        (3 * s2 - 2 * s) * h * this.ms[j]!) /
      h
    );
  }
}

interface StrideProfile {
  knee: PeriodicCurve;
  thigh: PeriodicCurve;
  /** Toe-off as a fraction of the gait cycle. */
  toeOff: number;
  /** Mean cadence (steps/min). */
  cadence: number;
}

const THIGH = new PeriodicCurve([
  [0, 24],
  [0.1, 22],
  [0.3, 7],
  [0.5, -9],
  [0.58, -7],
  [0.68, 6],
  [0.85, 27],
  [0.95, 26],
]);

export const STRIDE_PROFILES: Record<StrideKind, StrideProfile> = {
  // Healthy pattern: loading response ~17°, peak swing flexion ~62°.
  normal: {
    knee: new PeriodicCurve([
      [0, 3],
      [0.05, 8],
      [0.13, 17],
      [0.25, 11],
      [0.38, 4],
      [0.48, 7],
      [0.55, 18],
      [0.61, 38],
      [0.72, 62],
      [0.82, 45],
      [0.92, 12],
      [0.97, 3],
    ]),
    thigh: THIGH,
    toeOff: 0.61,
    cadence: 96,
  },
  // Stiff-knee gait: peak swing flexion ~31° (below the 40° default target), slower cadence.
  'stiff-knee': {
    knee: new PeriodicCurve([
      [0, 3],
      [0.05, 6],
      [0.13, 11],
      [0.25, 8],
      [0.38, 4],
      [0.48, 6],
      [0.55, 11],
      [0.62, 20],
      [0.72, 31],
      [0.82, 24],
      [0.92, 8],
      [0.97, 3],
    ]),
    thigh: THIGH,
    toeOff: 0.62,
    cadence: 84,
  },
  // Knee snaps back to about −8° in mid-stance for ~300 ms.
  hyperextension: {
    knee: new PeriodicCurve([
      [0, 2],
      [0.05, 6],
      [0.12, 11],
      [0.2, 3],
      [0.28, -5],
      [0.37, -8],
      [0.45, -5],
      [0.52, 4],
      [0.57, 16],
      [0.62, 38],
      [0.72, 60],
      [0.82, 44],
      [0.92, 11],
      [0.97, 2],
    ]),
    thigh: THIGH,
    toeOff: 0.62,
    cadence: 92,
  },
};

/** Stride order for the 'mixed' pattern (repeats). */
export const MIXED_SEQUENCE: readonly StrideKind[] = [
  ...Array<StrideKind>(6).fill('normal'),
  ...Array<StrideKind>(5).fill('stiff-knee'),
  ...Array<StrideKind>(4).fill('normal'),
  ...Array<StrideKind>(5).fill('hyperextension'),
];

export interface GaitSimulatorOptions {
  pattern?: GaitPattern;
  activity?: Activity;
  rateHz?: SampleRate;
  seed?: number;
  /** Add sensor noise and stride-to-stride variability (default true). */
  noise?: boolean;
  /** Brace mounting error that standing calibration removes (deg, default 4). */
  mountingOffsetDeg?: number;
  /** Start already calibrated (default false). */
  calibrated?: boolean;
  fsrFitted?: boolean;
  targets?: Targets;
  battery?: number;
  /** Device time of the first sample (ms since boot, default 15000). */
  bootMs?: number;
  startSeq?: number;
}

const ANGLE_NOISE_DEG = 0.2;
const GYRO_NOISE_DPS = 3;
const HYPER_PERSIST_MS = 40;
const HYPER_HYSTERESIS_DEG = 2;
const CALIBRATION_MS = 3000;
const BATTERY_DRAIN_MS = 120_000;
const START_PHASE = 0.35; // start walking in mid-stance

export class GaitSimulator {
  private readonly rng: Prng;
  private readonly noise: boolean;
  private readonly mountingOffset: number;
  private readonly fsrFitted: boolean;

  private _pattern: GaitPattern;
  private _activity: Activity;
  private _rate: SampleRate;
  private _targets: Targets;
  private _battery: number;

  private t: number;
  private seq: number;
  private zeroOffset: number;
  private _calibrated: boolean;
  private calib: { remaining: number; sum: number; n: number } | null = null;
  private batteryMs = 0;
  private activityMs = 0;

  // Stride state
  private p = START_PHASE;
  private strideTime = 1.25;
  private amp = 1;
  private kind: StrideKind = 'normal';
  private mixedIndex = 0;
  private swingSeen = false;
  private peakSwing = -Infinity;
  private strideCount = 0;

  // Hyperextension detector state
  private belowMs = 0;
  private hyperArmed = true;

  constructor(opts: GaitSimulatorOptions = {}) {
    this.rng = new Prng(opts.seed ?? 1);
    this.noise = opts.noise ?? true;
    this.mountingOffset = opts.mountingOffsetDeg ?? 4;
    this.fsrFitted = opts.fsrFitted ?? false;
    this._pattern = opts.pattern ?? 'normal';
    this._activity = opts.activity ?? 'walking';
    this._rate = opts.rateHz ?? DEFAULT_RATE_HZ;
    this._targets = { ...(opts.targets ?? DEFAULT_TARGETS) };
    this._battery = opts.battery ?? 87;
    this.t = opts.bootMs ?? 15_000;
    this.seq = (opts.startSeq ?? 0) & 0xffff;
    this._calibrated = opts.calibrated ?? false;
    this.zeroOffset = this._calibrated ? this.mountingOffset : 0;
    this.startStride(false);
    this.p = START_PHASE;
  }

  get pattern(): GaitPattern {
    return this._pattern;
  }
  get activity(): Activity {
    return this._activity;
  }
  get rateHz(): SampleRate {
    return this._rate;
  }
  get targets(): Targets {
    return { ...this._targets };
  }
  get battery(): number {
    return this._battery;
  }
  get calibrated(): boolean {
    return this._calibrated;
  }
  get calibrating(): boolean {
    return this.calib !== null;
  }
  /** Kind of the stride being generated right now. */
  get currentStrideKind(): StrideKind {
    return this.kind;
  }
  /** Completed strides (heel strikes) so far. */
  get strides(): number {
    return this.strideCount;
  }
  get cueEnabled(): boolean {
    return this._targets.cueMode !== 0;
  }

  /** Takes effect from the next stride. */
  setPattern(pattern: GaitPattern): void {
    this._pattern = pattern;
    if (pattern === 'mixed') this.mixedIndex = 0;
  }

  setActivity(activity: Activity): void {
    if (activity === this._activity) return;
    this._activity = activity;
    this.activityMs = 0;
    if (activity === 'walking') {
      this.startStride(false);
      this.p = START_PHASE;
    }
  }

  setRate(hz: SampleRate): void {
    this._rate = hz;
  }

  setTargets(targets: Targets): void {
    this._targets = { ...targets };
  }

  /** Average thigh − shank over the next 3 s and use it as the standing zero. */
  startCalibration(): void {
    this.calib = { remaining: Math.round((CALIBRATION_MS * this._rate) / 1000), sum: 0, n: 0 };
  }

  private gauss(sd: number): number {
    return this.noise ? this.rng.gaussian(0, sd) : 0;
  }

  private nextKind(): StrideKind {
    if (this._pattern !== 'mixed') return this._pattern;
    const k = MIXED_SEQUENCE[this.mixedIndex % MIXED_SEQUENCE.length]!;
    this.mixedIndex++;
    return k;
  }

  private startStride(heelStrike: boolean): void {
    this.kind = this.nextKind();
    const profile = STRIDE_PROFILES[this.kind];
    this.strideTime = (120 / profile.cadence) * (1 + this.gauss(0.025));
    this.amp = Math.min(1.08, Math.max(0.92, 1 + this.gauss(0.03)));
    if (heelStrike) this.strideCount++;
  }

  /** Generate the next sample (advances device time by one sample period). */
  next(): Sample {
    const dtMs = 1000 / this._rate;
    const dt = dtMs / 1000;
    this.t += dtMs;
    this.seq = (this.seq + 1) & 0xffff;
    this.activityMs += dtMs;
    this.drainBattery(dtMs);

    let events = 0;
    let kneeTrue: number;
    let thighTrue: number;
    let shankRate: number;
    let phase: GaitPhase = PHASE.UNKNOWN;
    let fsrHeel = 0;
    let fsrFore = 0;

    if (this._activity === 'walking') {
      const prevP = this.p;
      this.p += dt / this.strideTime;
      if (this.p >= 1) {
        // Heel strike: judge the stride that just ended (firmware rule, plan 6.5).
        events |= EVENT.HEEL_STRIKE;
        if (this.swingSeen && this.peakSwing < this._targets.swingMinDeg && this.cueEnabled) {
          events |= EVENT.STIFF_KNEE_CUE;
        }
        this.swingSeen = false;
        this.peakSwing = -Infinity;
        this.p -= 1;
        this.startStride(true);
      }
      const prof = STRIDE_PROFILES[this.kind];
      if (prevP < prof.toeOff && this.p >= prof.toeOff) events |= EVENT.TOE_OFF;

      const p = this.p;
      const T = this.strideTime;
      kneeTrue = this.amp * prof.knee.value(p);
      thighTrue = prof.thigh.value(p);
      shankRate = (prof.thigh.slope(p) - this.amp * prof.knee.slope(p)) / T;
      shankRate += this.pulse(p, 0.012, T, 14, -110) + this.pulse(p, prof.toeOff, T, 20, -150);
      phase = p < prof.toeOff ? PHASE.STANCE : PHASE.SWING;

      if (this.fsrFitted) {
        fsrHeel = 230 * bell(p, 0, 0.35) + this.gauss(3);
        fsrFore = 210 * bell(p, 0.2, prof.toeOff) + this.gauss(3);
      }
    } else if (this._activity === 'standing') {
      const w = (2 * Math.PI) / 4000;
      kneeTrue = 0.4 * Math.sin(w * this.activityMs);
      thighTrue = 3 + 0.5 * Math.sin(w * this.activityMs * 0.7);
      shankRate =
        0.5 * 0.7 * w * 1000 * Math.cos(w * this.activityMs * 0.7) -
        0.4 * w * 1000 * Math.cos(w * this.activityMs);
      if (this.fsrFitted) {
        fsrHeel = 120 + this.gauss(3);
        fsrFore = 110 + this.gauss(3);
      }
    } else {
      // Bending: slow 0 → 90° → 0 flexion over 6 s, thigh moves a quarter as much.
      const w = (2 * Math.PI) / 6000;
      kneeTrue = 45 * (1 - Math.cos(w * this.activityMs));
      thighTrue = 0.25 * kneeTrue;
      shankRate = -0.75 * 45 * w * 1000 * Math.sin(w * this.activityMs);
    }

    const thigh = thighTrue + this.gauss(ANGLE_NOISE_DEG);
    const shank = thighTrue - kneeTrue - this.mountingOffset + this.gauss(ANGLE_NOISE_DEG);
    const raw = thigh - shank;
    this.updateCalibration(raw);
    const knee = raw - this.zeroOffset;
    const gyro = shankRate + this.gauss(GYRO_NOISE_DPS);

    if (phase === PHASE.SWING) {
      this.swingSeen = true;
      if (knee > this.peakSwing) this.peakSwing = knee;
    }
    if (this.updateHyper(knee, phase, dtMs) && this.cueEnabled) {
      events |= EVENT.HYPEREXTENSION_CUE;
    }

    let flags = 0;
    if (this._calibrated) flags |= FLAG.CALIBRATED;
    if (this.fsrFitted) flags |= FLAG.FSR_FITTED;
    if (this.cueEnabled) flags |= FLAG.CUE_ENABLED;

    return {
      seq: this.seq,
      t: Math.round(this.t),
      knee,
      thigh,
      shank,
      gyro,
      phase,
      events,
      fsrHeel: Math.max(0, Math.min(255, fsrHeel)),
      fsrFore: Math.max(0, Math.min(255, fsrFore)),
      flags,
      battery: this._battery,
    };
  }

  /** Short Gaussian transient (deg/s) centred at phase `at`; widths in ms. */
  private pulse(p: number, at: number, strideS: number, sigmaMs: number, amp: number): number {
    let d = Math.abs(p - at);
    d = Math.min(d, 1 - d) * strideS * 1000;
    return amp * Math.exp(-((d / sigmaMs) ** 2));
  }

  /** Knee below the limit in stance for > 40 ms fires once; re-arms 2° above the limit. */
  private updateHyper(knee: number, phase: GaitPhase, dtMs: number): boolean {
    const limit = this._targets.hyperLimitDeg;
    if (phase === PHASE.STANCE && knee < limit) {
      this.belowMs += dtMs;
      if (this.belowMs > HYPER_PERSIST_MS && this.hyperArmed) {
        this.hyperArmed = false;
        return true;
      }
      return false;
    }
    this.belowMs = 0;
    if (knee > limit + HYPER_HYSTERESIS_DEG) this.hyperArmed = true;
    return false;
  }

  private updateCalibration(raw: number): void {
    if (!this.calib) return;
    this.calib.sum += raw;
    this.calib.n++;
    this.calib.remaining--;
    if (this.calib.remaining <= 0) {
      this.zeroOffset = this.calib.sum / this.calib.n;
      this._calibrated = true;
      this.calib = null;
    }
  }

  private drainBattery(dtMs: number): void {
    this.batteryMs += dtMs;
    if (this.batteryMs >= BATTERY_DRAIN_MS) {
      this.batteryMs -= BATTERY_DRAIN_MS;
      this._battery = Math.max(5, this._battery - 1);
    }
  }
}

/** Smooth 0→1→0 window over [a, b] (0 outside). */
function bell(p: number, a: number, b: number): number {
  if (p <= a || p >= b) return 0;
  return Math.sqrt(Math.sin((Math.PI * (p - a)) / (b - a)));
}
