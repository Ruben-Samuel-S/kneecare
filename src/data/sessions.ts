import type { FaultEvent, GaitCycleStats, SessionSummary, StrideMetrics } from '@/core/analysis';
import { decodeChunks, type SampleChunk } from '@/core/buffer';
import type { Sample, Targets } from '@/core/protocol';
import type {
  CalibrationInfo,
  GaitCycleRecord,
  KneecareDB,
  PatientRecord,
  SampleChunkRecord,
  SessionRecord,
  StrideRecord,
} from './db';

/** Everything Stop hands over to be stored (plan 3.4: Stop saves and opens the report). */
export interface SaveSessionInput {
  patientId: number | null;
  source: SessionRecord['source'];
  fw: string | null;
  deviceName: string | null;
  calibration: CalibrationInfo | null;
  targetsUsed: Targets;
  startedAt: number;
  endedAt: number;
  chunks: readonly SampleChunk[];
  strides: readonly StrideMetrics[];
  faults: readonly FaultEvent[];
  markers: readonly number[];
  sampleCount: number;
  summary: SessionSummary;
  gaitCycle: GaitCycleStats;
}

const round2 = (x: number) => Math.round(x * 100) / 100;

/** Float arrays → plain rounded numbers; null when no stride was averaged. */
export function toGaitCycleRecord(g: GaitCycleStats): GaitCycleRecord | null {
  if (g.n === 0) return null;
  return { mean: Array.from(g.mean, round2), sd: Array.from(g.sd, round2), n: g.n };
}

/** Store a finished session (record, strides, raw chunks) in one transaction. Returns its id. */
export async function saveSession(d: KneecareDB, input: SaveSessionInput): Promise<number> {
  const t0 = input.chunks[0]?.tStart ?? null;
  return d.transaction('rw', [d.sessions, d.strides, d.sampleChunks], async () => {
    const sessionId = await d.sessions.add({
      patientId: input.patientId,
      startedAt: input.startedAt,
      endedAt: input.endedAt,
      source: input.source,
      fw: input.fw,
      deviceName: input.deviceName,
      calibration: input.calibration,
      targetsUsed: input.targetsUsed,
      summary: input.summary,
      gaitCycle: toGaitCycleRecord(input.gaitCycle),
      faults: [...input.faults],
      markers: [...input.markers],
      t0,
      sampleCount: input.sampleCount,
      notes: '',
    } as SessionRecord);
    await d.strides.bulkAdd(input.strides.map((s) => ({ ...s, sessionId }) as StrideRecord));
    await d.sampleChunks.bulkAdd(
      input.chunks.map(
        (c) =>
          ({
            sessionId,
            idx: c.idx,
            tStart: c.tStart,
            tEnd: c.tEnd,
            count: c.count,
            data: c.data,
          }) as SampleChunkRecord,
      ),
    );
    return sessionId;
  });
}

export interface SessionReportData {
  session: SessionRecord;
  patient: PatientRecord | null;
  /** All strides in order, invalid ones included (charts show only valid ones). */
  strides: StrideRecord[];
  /** The same patient's session before this one, for the ↑/↓ comparison. */
  previous: SessionRecord | null;
}

/** Report data for one session, or null if it doesn't exist. */
export async function getSessionReport(
  d: KneecareDB,
  id: number,
): Promise<SessionReportData | null> {
  const session = await d.sessions.get(id);
  if (!session) return null;
  const [patient, strides, previous] = await Promise.all([
    session.patientId === null ? undefined : d.patients.get(session.patientId),
    d.strides.where('[sessionId+idx]').between([id, -Infinity], [id, Infinity]).toArray(),
    session.patientId === null
      ? undefined
      : d.sessions
          .where('patientId')
          .equals(session.patientId)
          .filter((s) => s.startedAt < session.startedAt)
          .toArray()
          .then((list) => list.sort((a, b) => b.startedAt - a.startedAt)[0]),
  ]);
  return { session, patient: patient ?? null, strides, previous: previous ?? null };
}

/** A patient's sessions, oldest first (progress charts). */
export async function listPatientSessions(
  d: KneecareDB,
  patientId: number,
): Promise<SessionRecord[]> {
  const list = await d.sessions.where('patientId').equals(patientId).toArray();
  return list.sort((a, b) => a.startedAt - b.startedAt);
}

/** Raw samples of a saved session, decoded with the protocol parser (for replay and CSV). */
export async function loadSessionSamples(
  d: KneecareDB,
  id: number,
): Promise<{ samples: Sample[]; bad: number }> {
  const chunks = await d.sampleChunks
    .where('[sessionId+idx]')
    .between([id, -Infinity], [id, Infinity])
    .toArray();
  return decodeChunks(chunks);
}

export async function updateSessionNotes(d: KneecareDB, id: number, notes: string): Promise<void> {
  await d.sessions.update(id, { notes });
}

/** Delete a session with its strides, raw data and validation runs. */
export async function deleteSession(d: KneecareDB, id: number): Promise<void> {
  await d.transaction('rw', [d.sessions, d.strides, d.sampleChunks, d.validationRuns], async () => {
    await Promise.all([
      d.strides.where('sessionId').equals(id).delete(),
      d.sampleChunks.where('sessionId').equals(id).delete(),
      d.validationRuns.where('sessionId').equals(id).delete(),
      d.sessions.delete(id),
    ]);
  });
}
