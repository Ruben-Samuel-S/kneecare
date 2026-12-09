import Dexie, { type EntityTable } from 'dexie';
import type { SessionSummary, StrideMetrics } from '@/core/analysis';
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

export interface CalibrationInfo {
  zeroDeg: number;
  at: number;
  bendCheckPassed: boolean | null;
}

export interface SessionRecord {
  id: number;
  patientId: number | null;
  startedAt: number;
  endedAt: number | null;
  source: 'ble' | 'demo' | 'replay';
  fw: string | null;
  calibration: CalibrationInfo | null;
  targetsUsed: Targets;
  summary: SessionSummary | null;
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
  r2: number;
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
