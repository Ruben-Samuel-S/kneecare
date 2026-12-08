import { FLAG } from '@/core/protocol';
import { LowPass } from './filters';
import { median } from './stats';

/**
 * Gait event detection from the shank gyro (plan Section 6.3), streaming.
 *
 * - mid-swing: positive gyro peak above an adaptive threshold
 *   (≥ 50% of the median of recent peaks, never below 100 °/s)
 * - toe-off: the negative minimum just before mid-swing
 * - heel strike: the first negative minimum after mid-swing
 * - refractory period between mid-swing peaks (300 ms)
 * - optional FSR confirmation: when an FSR is fitted, heel strike snaps to the heel-FSR
 *   loading onset near the gyro minimum and is marked `fsrConfirmed`
 *
 * Events come out with a short delay (a minimum is only known once the signal rises again),
 * and carry the time and sample index where they actually happened.
 */

export type GaitEventType = 'heelStrike' | 'toeOff' | 'midSwing';

export interface GaitEvent {
  type: GaitEventType;
  /** Time of the event (ms, same clock as the samples). */
  t: number;
  /** Index of the sample where it happened (as counted by the caller). */
  index: number;
  /** Shank gyro at the event (deg/s). */
  gyro: number;
  /** Heel strike only: true/false when an FSR was used to check it, undefined otherwise. */
  fsrConfirmed?: boolean;
}

export interface GaitEventOptions {
  /** Lowest mid-swing threshold (deg/s). */
  minPeakDps: number;
  /** Threshold as a fraction of the median of recent peaks. */
  peakFraction: number;
  /** How many recent peaks feed the median. */
  peakHistory: number;
  /** Minimum time between mid-swing peaks (ms). */
  refractoryMs: number;
  /** How far before mid-swing to look for toe-off (ms). */
  toeOffLookbackMs: number;
  /** Give up looking for heel strike this long after mid-swing (ms). */
  heelStrikeTimeoutMs: number;
  /** Rise above the running minimum that confirms heel strike (deg/s). */
  heelStrikeHysteresisDps: number;
  /** Use the heel FSR to confirm heel strike when the FSR-fitted flag is set. */
  fsrConfirm: boolean;
  /** Heel FSR level (0–255) that counts as loaded. */
  fsrThreshold: number;
  /** Search window for the FSR onset around the gyro heel strike (ms). */
  fsrWindowBeforeMs: number;
  fsrWindowAfterMs: number;
  /**
   * Optional gyro low-pass cutoff (Hz); 0 = off. Helps find strides on noisy real IMUs, but it
   * blunts the heel-strike impact spike, so heel-strike timing gets coarser (up to ~150 ms).
   */
  gyroLowPassHz: number;
  /** Sample rate used by the low-pass (Hz). */
  sampleRateHz: number;
}

export const DEFAULT_GAIT_EVENT_OPTIONS: GaitEventOptions = {
  minPeakDps: 100,
  peakFraction: 0.5,
  peakHistory: 7,
  refractoryMs: 300,
  toeOffLookbackMs: 600,
  heelStrikeTimeoutMs: 500,
  heelStrikeHysteresisDps: 20,
  fsrConfirm: true,
  fsrThreshold: 30,
  fsrWindowBeforeMs: 80,
  fsrWindowAfterMs: 150,
  gyroLowPassHz: 0,
  sampleRateHz: 50,
};

type State = 'seekPeak' | 'inPeak' | 'seekNegative' | 'trackMinimum';

interface Point {
  t: number;
  gyro: number;
  index: number;
}

const HISTORY = 512; // samples kept for look-back (5 s at 100 Hz)

export class GaitEventDetector {
  private readonly o: GaitEventOptions;
  private readonly lp: LowPass | null;

  // Look-back history (ring of typed arrays)
  private readonly ht = new Float64Array(HISTORY);
  private readonly hg = new Float64Array(HISTORY);
  private readonly hf = new Float64Array(HISTORY);
  private readonly hi = new Float64Array(HISTORY);
  private head = 0;
  private count = 0;

  private state: State = 'seekPeak';
  private peak: Point = { t: 0, gyro: -Infinity, index: 0 };
  private hsMin: Point = { t: 0, gyro: Infinity, index: 0 };
  private lastPeakT = -Infinity;
  private lastHeelStrikeT = -Infinity;
  private readonly recentPeaks: number[] = [];
  private readonly recentIntervals: number[] = [];
  /** Largest sub-threshold gyro peak since the last heel strike (for missed-stride recovery). */
  private candidate: Point | null = null;
  private pendingHeelStrike: GaitEvent | null = null;
  private fsrFitted = false;

  constructor(options: Partial<GaitEventOptions> = {}) {
    this.o = { ...DEFAULT_GAIT_EVENT_OPTIONS, ...options };
    this.lp =
      this.o.gyroLowPassHz > 0 ? new LowPass(this.o.gyroLowPassHz, this.o.sampleRateHz) : null;
  }

  /** Current mid-swing threshold (deg/s). */
  get threshold(): number {
    const m = this.recentPeaks.length ? median(this.recentPeaks) : 0;
    return Math.max(this.o.minPeakDps, this.o.peakFraction * m);
  }

  /**
   * Feed one sample. Returns the events confirmed by this sample (usually none).
   * `fsrFitted` should follow the packet flag; FSR confirmation only runs when it is true.
   */
  push(t: number, gyroDps: number, index: number, fsrHeel = 0, fsrFitted = false): GaitEvent[] {
    const gyro = this.lp ? this.lp.update(gyroDps) : gyroDps;
    this.fsrFitted = fsrFitted;
    this.record(t, gyro, fsrHeel, index);

    const out: GaitEvent[] = [];
    this.flushPendingHeelStrike(t, out);
    this.step(t, gyro, index, t, out);
    if (this.state === 'seekPeak') this.recoverMissedPeak(t, out);
    return out;
  }

  /**
   * End of recording: settle a heel strike still waiting for FSR data. Call once after the
   * last sample when analysing a finished session.
   */
  finish(): GaitEvent[] {
    const out: GaitEvent[] = [];
    this.flushPendingHeelStrike(Infinity, out);
    return out;
  }

  private step(t: number, gyro: number, index: number, now: number, out: GaitEvent[]): void {
    switch (this.state) {
      case 'seekPeak':
        if (gyro > this.threshold) {
          this.state = 'inPeak';
          this.peak = { t, gyro, index };
        } else if (gyro > this.o.minPeakDps && (!this.candidate || gyro > this.candidate.gyro)) {
          this.candidate = { t, gyro, index };
        }
        break;

      case 'inPeak':
        if (gyro > this.peak.gyro) this.peak = { t, gyro, index };
        if (gyro < 0.5 * this.threshold) this.confirmPeak(out);
        break;

      case 'seekNegative':
        if (t - this.peak.t > this.o.heelStrikeTimeoutMs) {
          this.state = 'seekPeak';
        } else if (gyro < 0) {
          this.state = 'trackMinimum';
          this.hsMin = { t, gyro, index };
        }
        break;

      case 'trackMinimum':
        if (gyro < this.hsMin.gyro) this.hsMin = { t, gyro, index };
        if (
          gyro > this.hsMin.gyro + this.o.heelStrikeHysteresisDps ||
          t - this.peak.t > this.o.heelStrikeTimeoutMs
        ) {
          this.heelStrike(now, out);
        }
        break;
    }
  }

  /**
   * Missed-stride recovery. If the swing peaks suddenly drop below half the recent median
   * (e.g. normal → stiff-knee), no peak is found for longer than ~1.6 stride times. Then the
   * biggest sub-threshold peak seen since the last heel strike is accepted as mid-swing, the
   * threshold adapts, and that stride's heel strike is found by replaying the history.
   */
  private recoverMissedPeak(now: number, out: GaitEvent[]): void {
    const c = this.candidate;
    if (!c || this.recentIntervals.length < 2) return;
    const expected = median(this.recentIntervals);
    if (now - this.lastPeakT < 1.6 * expected || now - c.t < 0.5 * expected) return;

    this.candidate = null;
    this.peak = c;
    this.confirmPeak(out);
    if (this.state !== 'seekNegative') return;
    this.eachHistory((t, g, _f, index) => {
      if (t <= c.t) return;
      this.step(t, g, index, now, out);
      if (this.state === 'seekPeak') return false; // heel strike found (or timed out)
    });
  }

  reset(): void {
    this.head = 0;
    this.count = 0;
    this.state = 'seekPeak';
    this.lastPeakT = -Infinity;
    this.lastHeelStrikeT = -Infinity;
    this.recentPeaks.length = 0;
    this.recentIntervals.length = 0;
    this.candidate = null;
    this.pendingHeelStrike = null;
    this.lp?.reset();
  }

  private record(t: number, gyro: number, fsr: number, index: number): void {
    const i = this.head;
    this.ht[i] = t;
    this.hg[i] = gyro;
    this.hf[i] = fsr;
    this.hi[i] = index;
    this.head = (i + 1) % HISTORY;
    if (this.count < HISTORY) this.count++;
  }

  /** Visit history oldest → newest. Stop early by returning false. */
  private eachHistory(fn: (t: number, gyro: number, fsr: number, index: number) => boolean | void) {
    for (let k = 0; k < this.count; k++) {
      const p = (this.head - this.count + k + HISTORY) % HISTORY;
      if (fn(this.ht[p]!, this.hg[p]!, this.hf[p]!, this.hi[p]!) === false) return;
    }
  }

  private confirmPeak(out: GaitEvent[]): void {
    const peak = this.peak;
    if (peak.t - this.lastPeakT < this.o.refractoryMs) {
      this.state = 'seekPeak';
      return;
    }
    const interval = peak.t - this.lastPeakT;
    if (interval < 4000) {
      this.recentIntervals.push(interval);
      if (this.recentIntervals.length > this.o.peakHistory) this.recentIntervals.shift();
    }
    this.lastPeakT = peak.t;
    this.candidate = null;
    this.recentPeaks.push(peak.gyro);
    if (this.recentPeaks.length > this.o.peakHistory) this.recentPeaks.shift();

    // Toe-off: most negative gyro in the window before the peak (after the last heel strike).
    const from = Math.max(peak.t - this.o.toeOffLookbackMs, this.lastHeelStrikeT + 50);
    let to: Point | null = null;
    this.eachHistory((t, g, _f, index) => {
      if (t >= peak.t) return false;
      if (t > from && g < 0 && (to === null || g < to.gyro)) to = { t, gyro: g, index };
    });
    const toeOff = to as Point | null;
    if (toeOff) out.push({ type: 'toeOff', ...toeOff });
    out.push({ type: 'midSwing', t: peak.t, gyro: peak.gyro, index: peak.index });
    this.state = 'seekNegative';
  }

  private heelStrike(now: number, out: GaitEvent[]): void {
    const ev: GaitEvent = { type: 'heelStrike', ...this.hsMin };
    this.state = 'seekPeak';
    this.candidate = null;
    this.lastHeelStrikeT = ev.t;
    if (this.o.fsrConfirm && this.fsrFitted) {
      this.pendingHeelStrike = ev; // resolved once the FSR window has passed
      this.flushPendingHeelStrike(now, out);
    } else {
      out.push(ev);
    }
  }

  /** Resolve a heel strike waiting for FSR data after it. */
  private flushPendingHeelStrike(now: number, out: GaitEvent[]): void {
    const ev = this.pendingHeelStrike;
    if (!ev || now < ev.t + this.o.fsrWindowAfterMs) return;
    this.pendingHeelStrike = null;

    const lo = ev.t - this.o.fsrWindowBeforeMs;
    const hi = ev.t + this.o.fsrWindowAfterMs;
    const thr = this.o.fsrThreshold;
    let prevFsr = NaN;
    let onset: Point | null = null;
    let loaded = false;
    this.eachHistory((t, g, f, index) => {
      if (t > hi) return false;
      if (t >= lo) {
        if (f >= thr) loaded = true;
        if (f >= thr && prevFsr < thr && onset === null) onset = { t, gyro: g, index };
      }
      prevFsr = f;
    });
    const found = onset as Point | null;
    if (found) {
      this.lastHeelStrikeT = found.t;
      out.push({ ...found, type: 'heelStrike', fsrConfirmed: true });
    } else {
      out.push({ ...ev, fsrConfirmed: loaded });
    }
  }
}

/** Run the detector over a whole recording. */
export function detectGaitEvents(
  samples: ReadonlyArray<{ t: number; gyro: number; fsrHeel?: number; flags?: number }>,
  options?: Partial<GaitEventOptions>,
): GaitEvent[] {
  const d = new GaitEventDetector(options);
  const events: GaitEvent[] = [];
  samples.forEach((s, i) => {
    const fitted = ((s.flags ?? 0) & FLAG.FSR_FITTED) !== 0;
    for (const e of d.push(s.t, s.gyro, i, s.fsrHeel ?? 0, fitted)) events.push(e);
  });
  events.push(...d.finish());
  return events;
}
