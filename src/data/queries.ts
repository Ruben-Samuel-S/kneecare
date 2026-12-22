import type { KneecareDB, PatientRecord, SessionRecord } from './db';

const WEEK_MS = 7 * 24 * 3600 * 1000;

export interface HomeStats {
  patients: number;
  sessions: number;
  /** Valid strides recorded in the last 7 days. */
  stridesThisWeek: number;
}

export async function getHomeStats(d: KneecareDB, now = Date.now()): Promise<HomeStats> {
  const [patients, sessions, recent] = await Promise.all([
    d.patients.count(),
    d.sessions.count(),
    d.sessions
      .where('startedAt')
      .aboveOrEqual(now - WEEK_MS)
      .toArray(),
  ]);
  const stridesThisWeek = recent.reduce((sum, s) => sum + (s.summary?.strideCount ?? 0), 0);
  return { patients, sessions, stridesThisWeek };
}

/**
 * Brace sessions that ended after `since` (all when null), so the last backup lacks them.
 * Demo walks and replays don't count: they can be made again.
 */
export async function countBraceSessionsSince(
  d: KneecareDB,
  since: number | null,
): Promise<number> {
  return d.sessions
    .filter((s) => s.source === 'ble' && (s.endedAt ?? s.startedAt) > (since ?? 0))
    .count();
}

export interface SessionRow {
  id: number;
  patientCode: string | null;
  startedAt: number;
  durationS: number | null;
  strides: number | null;
  faultRatePct: number | null;
  source: SessionRecord['source'];
}

/** Newest sessions first, with the patient code joined in. */
export async function getRecentSessions(d: KneecareDB, limit = 5): Promise<SessionRow[]> {
  const sessions = await d.sessions.orderBy('startedAt').reverse().limit(limit).toArray();
  const ids = [...new Set(sessions.map((s) => s.patientId).filter((x): x is number => x !== null))];
  const patients = await d.patients.bulkGet(ids);
  const codeById = new Map(
    patients.filter((p): p is PatientRecord => !!p).map((p) => [p.id, p.code]),
  );
  return sessions.map((s) => ({
    id: s.id,
    patientCode: s.patientId === null ? null : (codeById.get(s.patientId) ?? null),
    startedAt: s.startedAt,
    durationS: s.summary?.durationS ?? (s.endedAt ? (s.endedAt - s.startedAt) / 1000 : null),
    strides: s.summary?.strideCount ?? null,
    faultRatePct: s.summary?.faultRatePct ?? null,
    source: s.source,
  }));
}

export function listPatients(d: KneecareDB): Promise<PatientRecord[]> {
  return d.patients.orderBy('createdAt').reverse().toArray();
}

/** Settings → "Delete all data". */
export async function clearAllData(d: KneecareDB): Promise<void> {
  await d.transaction(
    'rw',
    [d.patients, d.sessions, d.strides, d.sampleChunks, d.validationRuns],
    async () => {
      await Promise.all([
        d.patients.clear(),
        d.sessions.clear(),
        d.strides.clear(),
        d.sampleChunks.clear(),
        d.validationRuns.clear(),
      ]);
    },
  );
}
