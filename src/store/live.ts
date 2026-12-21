import { create } from 'zustand';
import type { FaultEvent, LiveKpis, SessionAnalysis, StrideMetrics } from '@/core/analysis';
import type { Recording } from '@/core/buffer';

export const EMPTY_KPIS: LiveKpis = {
  strides: 0,
  cadence: null,
  lastPeakSwingDeg: null,
  romDeg: null,
  stiffKneeCount: 0,
  hyperextensionCount: 0,
  faultRatePct: null,
};

export interface FaultAlert {
  id: number;
  fault: FaultEvent;
}

export interface SessionResult {
  recording: Recording;
  analysis: SessionAnalysis;
  /** Id of the saved session (opens its report); null if nothing was recorded or saving failed. */
  sessionId: number | null;
  saveError: string | null;
}

/**
 * One alert per fault type, the newest: a patient with a fault on every stride would otherwise
 * bury the numbers (and a screen reader) in repeats. The fault counts are in the KPIs.
 */
function newestPerType(alerts: readonly FaultAlert[]): FaultAlert[] {
  return alerts.filter((a, i) => !alerts.some((b, k) => k > i && b.fault.type === a.fault.type));
}

interface LiveState {
  /** Running KPIs from the analysis worker (changes once per stride, not per sample). */
  kpis: LiveKpis;
  lastStride: StrideMetrics | null;
  alerts: FaultAlert[];
  /** The session just stopped (saved to this device unless `saveError` says otherwise). */
  lastResult: SessionResult | null;
  resetLive: () => void;
  applyUpdate: (u: { strides: StrideMetrics[]; faults: FaultEvent[]; kpis: LiveKpis }) => void;
  dismissAlert: (id: number) => void;
  setResult: (r: SessionResult | null) => void;
}

let nextAlertId = 1;

export const useLive = create<LiveState>()((set) => ({
  kpis: EMPTY_KPIS,
  lastStride: null,
  alerts: [],
  lastResult: null,
  resetLive: () => set({ kpis: EMPTY_KPIS, lastStride: null, alerts: [] }),
  applyUpdate: ({ strides, faults, kpis }) =>
    set((s) => ({
      kpis,
      lastStride: strides.at(-1) ?? s.lastStride,
      alerts: faults.length
        ? newestPerType([...s.alerts, ...faults.map((fault) => ({ id: nextAlertId++, fault }))])
        : s.alerts,
    })),
  dismissAlert: (id) => set((s) => ({ alerts: s.alerts.filter((a) => a.id !== id) })),
  setResult: (lastResult) => set({ lastResult }),
}));
