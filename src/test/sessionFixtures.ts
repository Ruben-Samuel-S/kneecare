import { analyzeSamples } from '@/core/analysis';
import { SessionRecorder } from '@/core/buffer';
import { DEFAULT_TARGETS, type Targets } from '@/core/protocol';
import type { GaitPattern } from '@/core/sources';
import type { SaveSessionInput } from '@/data';
import { simulate } from './gaitHelpers';

export interface FixtureOptions {
  patientId?: number | null;
  pattern?: GaitPattern;
  seconds?: number;
  seed?: number;
  startedAt?: number;
  targets?: Targets;
}

/** A realistic stopped session (simulated walk → recorder chunks → analyzer), ready to save. */
export function sessionInput(opts: FixtureOptions = {}): SaveSessionInput {
  const {
    patientId = null,
    pattern = 'normal',
    seconds = 20,
    seed = 5,
    startedAt = Date.UTC(2026, 11, 1, 10),
    targets = DEFAULT_TARGETS,
  } = opts;
  const { samples } = simulate({ pattern, seed }, seconds);
  const rec = new SessionRecorder(startedAt);
  for (const s of samples) rec.push(s);
  const recording = rec.finish(startedAt + seconds * 1000);
  const analysis = analyzeSamples(samples, { targets });
  return {
    patientId,
    source: 'demo',
    fw: 'demo-1.0.0',
    deviceName: 'SKO-Brace-DEMO',
    calibration: null,
    targetsUsed: targets,
    startedAt,
    endedAt: recording.endedAt,
    chunks: recording.chunks,
    strides: analysis.strides,
    faults: analysis.faults,
    markers: [],
    sampleCount: recording.sampleCount,
    summary: analysis.summary,
    gaitCycle: analysis.gaitCycle,
  };
}
