import { OnlineGaitAnalyzer, analyzeSamples, type AnalyzerOptions } from '@/core/analysis';
import type {
  FaultEvent,
  GaitEvent,
  LiveKpis,
  SessionAnalysis,
  StrideMetrics,
} from '@/core/analysis';
import type { Sample, Targets } from '@/core/protocol';

/** Messages to the analysis worker. */
export type AnalysisRequest =
  /** Start a live session (resets any previous one). */
  | { type: 'start'; options: AnalyzerOptions }
  /** Live samples, batched (e.g. once per animation frame). */
  | { type: 'samples'; samples: Sample[] }
  | { type: 'targets'; targets: Targets }
  /** Stop the live session and return its full analysis. */
  | { type: 'finish'; id: number }
  /** Analyse a whole recording (replay / saved session). */
  | { type: 'analyze'; id: number; samples: Sample[]; options: AnalyzerOptions };

/** Messages from the analysis worker. */
export type AnalysisResponse =
  | {
      type: 'update';
      events: GaitEvent[];
      strides: StrideMetrics[];
      faults: FaultEvent[];
      kpis: LiveKpis;
    }
  | { type: 'result'; id: number; analysis: SessionAnalysis }
  | { type: 'error'; id?: number; message: string };

/**
 * Message handling for the analysis worker, kept free of worker globals so it can be unit
 * tested. analysis.worker.ts only forwards messages to it.
 */
export class AnalysisHost {
  private live: OnlineGaitAnalyzer | null = null;

  handle(msg: AnalysisRequest): AnalysisResponse[] {
    try {
      switch (msg.type) {
        case 'start':
          this.live = new OnlineGaitAnalyzer(msg.options);
          return [];
        case 'samples': {
          if (!this.live) return [{ type: 'error', message: 'No live session: send start first' }];
          const u = this.live.pushMany(msg.samples);
          if (!u.events.length && !u.strides.length && !u.faults.length) return [];
          return [{ type: 'update', ...u, kpis: this.live.kpis }];
        }
        case 'targets':
          this.live?.setTargets(msg.targets);
          return [];
        case 'finish': {
          if (!this.live) {
            return [{ type: 'error', id: msg.id, message: 'No live session to finish' }];
          }
          const out: AnalysisResponse[] = [];
          const u = this.live.finish();
          if (u.events.length || u.strides.length || u.faults.length) {
            out.push({ type: 'update', ...u, kpis: this.live.kpis });
          }
          out.push({ type: 'result', id: msg.id, analysis: this.live.analysis() });
          this.live = null;
          return out;
        }
        case 'analyze':
          return [
            { type: 'result', id: msg.id, analysis: analyzeSamples(msg.samples, msg.options) },
          ];
      }
    } catch (err) {
      const id = 'id' in msg ? msg.id : undefined;
      return [{ type: 'error', id, message: err instanceof Error ? err.message : String(err) }];
    }
  }
}
