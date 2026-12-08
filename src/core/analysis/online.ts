import { RingBuffer } from '@/core/buffer';
import { FLAG, PHASE, type Sample, type Targets } from '@/core/protocol';
import { HyperextensionDetector, stiffKneeFault, type FaultEvent } from './faults';
import { GaitEventDetector, type GaitEvent, type GaitEventOptions } from './gaitEvents';
import { gaitCycleStats, resampleStride, type GaitCycleStats } from './gaitCycle';
import {
  DEFAULT_STRIDE_LIMITS,
  computeStrideMetrics,
  type StrideLimits,
  type StrideMetrics,
} from './strides';
import { liveKpis, summarizeSession, type LiveKpis, type SessionSummary } from './summary';

export interface AnalyzerOptions {
  targets: Targets;
  events?: Partial<GaitEventOptions>;
  stride?: Partial<StrideLimits>;
  /** Raw samples kept to cut strides out of (s, default 8). */
  bufferSeconds?: number;
  /** Highest sample rate expected (Hz, default 100). */
  maxRateHz?: number;
}

export interface AnalyzerUpdate {
  events: GaitEvent[];
  strides: StrideMetrics[];
  faults: FaultEvent[];
}

export interface SessionAnalysis {
  events: GaitEvent[];
  strides: StrideMetrics[];
  faults: FaultEvent[];
  summary: SessionSummary;
  gaitCycle: GaitCycleStats;
}

/** Packet phases are trusted while the device reported one within this time (ms). */
const DEVICE_PHASE_FRESH_MS = 1000;
/** Without device phases, "walking" means a heel strike within this time (ms). */
const DERIVED_STANCE_WINDOW_MS = 2000;

const isEmpty = (u: AnalyzerUpdate) => !u.events.length && !u.strides.length && !u.faults.length;

/**
 * The app's mirror of the firmware algorithms (plan 4.3), run sample by sample.
 * Live sessions, replays and saved-session analysis all go through this one class, so they
 * always agree. Packet event bits are not used: the app detects events itself, which lets it
 * analyse CSV/Serial logs and double-check the firmware.
 *
 * Stance for the hyperextension rule comes from the packet phase when the device sends one;
 * otherwise it is derived: after a detected heel strike and before the next toe-off.
 */
export class OnlineGaitAnalyzer {
  private targets: Targets;
  private readonly detector: GaitEventDetector;
  private readonly hyper: HyperextensionDetector;
  private readonly limits: StrideLimits;
  private readonly buffer: RingBuffer;

  private count = 0;
  private firstT: number | null = null;
  private lastT = 0;
  private prevHeelStrike: GaitEvent | null = null;
  private lastHeelStrikeT = -Infinity;
  private lastToeOffT = -Infinity;
  private lastDevicePhaseT = -Infinity;

  private readonly _events: GaitEvent[] = [];
  private readonly _strides: StrideMetrics[] = [];
  private readonly _faults: FaultEvent[] = [];
  private readonly curves: Float64Array[] = [];

  constructor(options: AnalyzerOptions) {
    this.targets = { ...options.targets };
    this.detector = new GaitEventDetector(options.events);
    this.hyper = new HyperextensionDetector(this.targets.hyperLimitDeg);
    this.limits = { ...DEFAULT_STRIDE_LIMITS, ...options.stride };
    this.buffer = RingBuffer.forDuration(options.bufferSeconds ?? 8, options.maxRateHz ?? 100);
  }

  get events(): readonly GaitEvent[] {
    return this._events;
  }
  get strides(): readonly StrideMetrics[] {
    return this._strides;
  }
  get faults(): readonly FaultEvent[] {
    return this._faults;
  }
  get kpis(): LiveKpis {
    return liveKpis(this._strides, this._faults);
  }

  /** New targets apply to strides and stance phases from now on. */
  setTargets(targets: Targets): void {
    this.targets = { ...targets };
    this.hyper.setLimit(targets.hyperLimitDeg);
  }

  push(s: Sample): AnalyzerUpdate {
    const update: AnalyzerUpdate = { events: [], strides: [], faults: [] };
    const index = this.count++;
    this.firstT ??= s.t;
    this.lastT = s.t;
    this.buffer.push(s);

    const fsrFitted = (s.flags & FLAG.FSR_FITTED) !== 0;
    this.handleEvents(this.detector.push(s.t, s.gyro, index, s.fsrHeel, fsrFitted), update);

    if (s.phase !== PHASE.UNKNOWN) this.lastDevicePhaseT = s.t;
    const inStance =
      s.t - this.lastDevicePhaseT < DEVICE_PHASE_FRESH_MS
        ? s.phase === PHASE.STANCE
        : s.t - this.lastHeelStrikeT < DERIVED_STANCE_WINDOW_MS &&
          this.lastToeOffT < this.lastHeelStrikeT;
    const fault = this.hyper.push(s.t, s.knee, inStance);
    if (fault) {
      this._faults.push(fault);
      update.faults.push(fault);
    }
    return update;
  }

  pushMany(samples: readonly Sample[]): AnalyzerUpdate {
    const all: AnalyzerUpdate = { events: [], strides: [], faults: [] };
    for (const s of samples) {
      const u = this.push(s);
      if (isEmpty(u)) continue;
      all.events.push(...u.events);
      all.strides.push(...u.strides);
      all.faults.push(...u.faults);
    }
    return all;
  }

  /** End of recording: settle events still waiting for data. */
  finish(): AnalyzerUpdate {
    const update: AnalyzerUpdate = { events: [], strides: [], faults: [] };
    this.handleEvents(this.detector.finish(), update);
    return update;
  }

  /** Mean ± SD knee curve over valid strides. */
  gaitCycle(): GaitCycleStats {
    return gaitCycleStats(this.curves);
  }

  /** Everything so far, for the report. */
  analysis(): SessionAnalysis {
    const durationS = this.firstT === null ? 0 : (this.lastT - this.firstT) / 1000;
    return {
      events: [...this._events],
      strides: this._strides.map((s) => ({ ...s, faults: [...s.faults] })),
      faults: this._faults.map((f) => ({ ...f })),
      summary: summarizeSession(this._strides, this._faults, durationS),
      gaitCycle: this.gaitCycle(),
    };
  }

  private handleEvents(events: GaitEvent[], update: AnalyzerUpdate): void {
    for (const ev of events) {
      this._events.push(ev);
      update.events.push(ev);
      if (ev.type === 'toeOff') {
        this.lastToeOffT = ev.t;
      } else if (ev.type === 'heelStrike') {
        if (this.prevHeelStrike) {
          const stride = this.closeStride(this.prevHeelStrike, ev);
          if (stride) {
            update.strides.push(stride);
            const f = stiffKneeFault(stride, this.targets);
            if (f) {
              stride.faults.push('stiff-knee');
              this._faults.push(f);
              update.faults.push(f);
            }
          }
        }
        this.prevHeelStrike = ev;
        this.lastHeelStrikeT = ev.t;
      }
    }
  }

  /** Cut the stride between two heel strikes out of the buffer and measure it. */
  private closeStride(a: GaitEvent, b: GaitEvent): StrideMetrics | null {
    // A gap longer than any real stride is a pause between walking bouts, not a stride.
    if ((b.t - a.t) / 1000 > this.limits.maxStrideS) return null;
    const base = this.buffer.totalPushed - this.buffer.size; // global index of buffer[0]
    const l0 = a.index - base;
    const l1 = b.index - base;
    if (l0 < 0 || l1 >= this.buffer.size || l1 <= l0) return null; // too long ago to measure

    const n = l1 - l0 + 1;
    const t = new Float64Array(n);
    const knee = new Float64Array(n);
    for (let k = 0; k < n; k++) {
      t[k] = this.buffer.value('t', l0 + k);
      knee[k] = this.buffer.value('knee', l0 + k);
    }
    const toeOff = this.lastToeOffT > a.t && this.lastToeOffT < b.t ? this.lastToeOffT : null;
    const stride = computeStrideMetrics(
      this._strides.length,
      t,
      knee,
      a.t,
      b.t,
      toeOff,
      this.limits,
    );

    // Hyperextension faults that fired during this stride belong to it.
    for (let i = this._faults.length - 1; i >= 0; i--) {
      const f = this._faults[i]!;
      if (f.t < a.t) break;
      if (f.type === 'hyperextension' && f.strideIdx === null && f.t < b.t) {
        f.strideIdx = stride.idx;
        if (!stride.faults.includes('hyperextension')) stride.faults.push('hyperextension');
      }
    }

    this._strides.push(stride);
    if (stride.valid) this.curves.push(resampleStride(t, knee, a.t, b.t));
    return stride;
  }
}

/** Analyse a whole recording (saved session or replay file). */
export function analyzeSamples(
  samples: readonly Sample[],
  options: AnalyzerOptions,
): SessionAnalysis {
  const a = new OnlineGaitAnalyzer(options);
  a.pushMany(samples);
  a.finish();
  return a.analysis();
}
