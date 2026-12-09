import { create } from 'zustand';
import { DEFAULT_TARGETS } from '@/core/protocol/commands';
import type { Targets } from '@/core/protocol/types';

export type RecordingState = 'idle' | 'recording' | 'paused';

export interface ActivePatient {
  id: number | null;
  code: string;
  side: 'L' | 'R';
}

/** Result of the calibration wizard (plan 3.3), kept with the session. */
export interface CalibrationRecord {
  /** Epoch ms. */
  at: number;
  source: 'ble' | 'demo' | 'replay';
  deviceName: string | null;
  /** Mean standing knee angle right after re-zero (deg, ~0). */
  zeroDeg: number;
  /** Highest knee angle in the bend check (deg). */
  bendPeakDeg: number;
}

interface SessionState {
  patient: ActivePatient | null;
  /** Targets in force (the patient's, else the plan defaults). Sent to the brace. */
  targets: Targets;
  recording: RecordingState;
  /** When the current recording stretch began (epoch ms); null unless recording. */
  runningSince: number | null;
  /** Time recorded before the last pause (ms). */
  accumulatedMs: number;
  calibration: CalibrationRecord | null;
  setPatient: (patient: ActivePatient | null) => void;
  setTargets: (targets: Targets) => void;
  setCalibration: (calibration: CalibrationRecord | null) => void;
  start: (now?: number) => void;
  pause: (now?: number) => void;
  stop: () => void;
}

/** Recorded time so far (pauses excluded). */
export function elapsedMs(
  s: Pick<SessionState, 'recording' | 'runningSince' | 'accumulatedMs'>,
  now = Date.now(),
): number {
  return (
    s.accumulatedMs + (s.recording === 'recording' && s.runningSince ? now - s.runningSince : 0)
  );
}

/** The session being recorded: patient, targets, REC state and timer (status bar). */
export const useSession = create<SessionState>()((set, get) => ({
  patient: null,
  targets: DEFAULT_TARGETS,
  recording: 'idle',
  runningSince: null,
  accumulatedMs: 0,
  calibration: null,
  setPatient: (patient) => set({ patient }),
  setCalibration: (calibration) => set({ calibration }),
  setTargets: (targets) => set({ targets }),
  start: (now = Date.now()) => {
    if (get().recording === 'recording') return;
    set({ recording: 'recording', runningSince: now });
  },
  pause: (now = Date.now()) => {
    const s = get();
    if (s.recording !== 'recording') return;
    set({ recording: 'paused', accumulatedMs: elapsedMs(s, now), runningSince: null });
  },
  stop: () => set({ recording: 'idle', runningSince: null, accumulatedMs: 0 }),
}));
