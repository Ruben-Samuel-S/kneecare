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

/** Most alerts on screen at once; older ones drop off. */
const MAX_ALERTS = 3;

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
        ? [...s.alerts, ...faults.map((fault) => ({ id: nextAlertId++, fault }))].slice(-MAX_ALERTS)
        : s.alerts,
    })),
  dismissAlert: (id) => set((s) => ({ alerts: s.alerts.filter((a) => a.id !== id) })),
  setResult: (lastResult) => set({ lastResult }),
}));
