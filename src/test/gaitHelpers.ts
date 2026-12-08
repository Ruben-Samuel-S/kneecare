// Test helpers: split samples into strides using the heel-strike event bits (ground truth).
import { EVENT, PHASE, type Sample } from '@/core/protocol';
import { GaitSimulator, type GaitSimulatorOptions, type StrideKind } from '@/core/sources';

export interface StrideSummary {
  start: number;
  end: number;
  durationMs: number;
  cadence: number;
  peakSwing: number;
  minStance: number;
  maxGyro: number;
  maxGyroPhase: number;
  toeOffs: number;
  stiffCues: number;
  hyperCues: number;
}

export function splitStrides(samples: readonly Sample[]): StrideSummary[] {
  const hs: number[] = [];
  samples.forEach((s, i) => {
    if (s.events & EVENT.HEEL_STRIKE) hs.push(i);
  });
  const out: StrideSummary[] = [];
  for (let k = 0; k + 1 < hs.length; k++) {
    const a = hs[k]!;
    const b = hs[k + 1]!;
    const seg = samples.slice(a, b);
    let peakSwing = -Infinity;
    let minStance = Infinity;
    let maxGyro = -Infinity;
    let maxGyroPhase: number = PHASE.UNKNOWN;
    let toeOffs = 0;
    let hyperCues = 0;
    for (const s of seg) {
      if (s.phase === PHASE.SWING) peakSwing = Math.max(peakSwing, s.knee);
      if (s.phase === PHASE.STANCE) minStance = Math.min(minStance, s.knee);
      if (s.gyro > maxGyro) {
        maxGyro = s.gyro;
        maxGyroPhase = s.phase;
      }
      if (s.events & EVENT.TOE_OFF) toeOffs++;
      if (s.events & EVENT.HYPEREXTENSION_CUE) hyperCues++;
    }
    const durationMs = samples[b]!.t - samples[a]!.t;
    out.push({
      start: a,
      end: b,
      durationMs,
      cadence: 120_000 / durationMs,
      peakSwing,
      minStance,
      maxGyro,
      maxGyroPhase,
      toeOffs,
      // The stiff-knee cue for a stride fires on the heel strike that ends it.
      stiffCues: samples[b]!.events & EVENT.STIFF_KNEE_CUE ? 1 : 0,
      hyperCues,
    });
  }
  return out;
}

/** Simulated recording plus the true stride kind at every sample (for scoring). */
export function simulate(
  opts: GaitSimulatorOptions,
  seconds: number,
): { samples: Sample[]; kinds: StrideKind[] } {
  const sim = new GaitSimulator({ calibrated: true, ...opts });
  const samples: Sample[] = [];
  const kinds: StrideKind[] = [];
  for (let i = 0; i < Math.round(seconds * sim.rateHz); i++) {
    samples.push(sim.next());
    kinds.push(sim.currentStrideKind);
  }
  return { samples, kinds };
}
