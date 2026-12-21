import Dexie, { type EntityTable } from 'dexie';
import type { FaultEvent, SessionSummary, StrideMetrics } from '@/core/analysis';
import type { Targets } from '@/core/protocol';

/** Plan Section 7. Patients are stored by code only, never by name. */
export interface PatientRecord {
  id: number;
  code: string;
  side: 'L' | 'R';
  notes: string;
  targets: Targets;
  createdAt: number;
}

/** Result of the calibration wizard (plan 3.3) used for this session. */
export interface CalibrationInfo {
  /** Epoch ms. */
  at: number;
  /** Mean standing knee angle right after re-zero (deg, ~0). */
  zeroDeg: number;
  /** Highest knee angle in the bend check (deg). */
  bendPeakDeg: number;
  deviceName: string | null;
}

/** Mean ± SD knee angle over 0–100% of the gait cycle (101 points, plan 6.6). */
export interface GaitCycleRecord {
  mean: number[];
  sd: number[];
  /** Strides averaged. */
  n: number;
}

export interface SessionRecord {
  id: number;
  patientId: number | null;
  startedAt: number;
  endedAt: number | null;
  source: 'ble' | 'demo' | 'replay';
  fw: string | null;
  deviceName: string | null;
  calibration: CalibrationInfo | null;
  targetsUsed: Targets;
  summary: SessionSummary | null;
  gaitCycle: GaitCycleRecord | null;
  /** Every fault with its time and value (fault table). */
  faults: FaultEvent[];
  /** Sample times marked with "Mark event". */
  markers: number[];
  /** Device time of the first sample (ms): report times are shown relative to it. */
  t0: number | null;
  sampleCount: number;
  notes: string;
}

export interface StrideRecord extends Omit<StrideMetrics, 'idx'> {
  id: number;
  sessionId: number;
  idx: number;
}

/** Raw packets in 10 s chunks. */
export interface SampleChunkRecord {
  id: number;
  sessionId: number;
  idx: number;
  /** Device time of the first and last packet (ms). */
  tStart: number;
  tEnd: number;
  count: number;
  /** `count` protocol v2.0 packets, 20 bytes each. */
  data: ArrayBuffer;
}

export interface ValidationRunRecord {
  id: number;
  sessionId: number;
  refSource: 'kinovea' | 'goniometer';
  offsetMs: number;
  mae: number;
  rmse: number;
  maxErr: number;
  /** Mean signed error, brace − reference (deg). */
  bias: number;
  /** Squared correlation; null when it is undefined (e.g. a constant reference). */
  r2: number | null;
  n: number;
  createdAt: number;
}

export type KneecareDB = Dexie & {
  patients: EntityTable<PatientRecord, 'id'>;
  sessions: EntityTable<SessionRecord, 'id'>;
  strides: EntityTable<StrideRecord, 'id'>;
  sampleChunks: EntityTable<SampleChunkRecord, 'id'>;
  validationRuns: EntityTable<ValidationRunRecord, 'id'>;
};

export function createDb(name = 'kneecare'): KneecareDB {
  const d = new Dexie(name) as KneecareDB;
  d.version(1).stores({
    patients: '++id, &code, createdAt',
    sessions: '++id, patientId, startedAt',
    strides: '++id, sessionId, [sessionId+idx]',
    sampleChunks: '++id, sessionId, [sessionId+idx]',
    validationRuns: '++id, sessionId, createdAt',
  });
  return d;
}

/** The app's database. All data stays on this device. */
export const db = createDb();
