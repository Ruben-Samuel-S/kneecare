import { base64ToBuffer, bufferToBase64 } from '@/lib/base64';
import type {
  KneecareDB,
  PatientRecord,
  SampleChunkRecord,
  SessionRecord,
  StrideRecord,
  ValidationRunRecord,
} from './db';
import { BACKUP_FORMAT, BACKUP_VERSION, backupSchema } from './schemas';

export interface BackupExport {
  format: typeof BACKUP_FORMAT;
  version: typeof BACKUP_VERSION;
  exportedAt: number;
  patients: PatientRecord[];
  sessions: SessionRecord[];
  strides: StrideRecord[];
  sampleChunks: (Omit<SampleChunkRecord, 'data'> & { data: string })[];
  validationRuns: ValidationRunRecord[];
}

/** Every table as one JSON-ready object (raw packets as base64). */
export async function exportAll(d: KneecareDB, now = Date.now()): Promise<BackupExport> {
  const [patients, sessions, strides, chunks, validationRuns] = await Promise.all([
    d.patients.toArray(),
    d.sessions.toArray(),
    d.strides.toArray(),
    d.sampleChunks.toArray(),
    d.validationRuns.toArray(),
  ]);
  return {
    format: BACKUP_FORMAT,
    version: BACKUP_VERSION,
    exportedAt: now,
    patients,
    sessions,
    strides,
    sampleChunks: chunks.map((c) => ({ ...c, data: bufferToBase64(c.data) })),
    validationRuns,
  };
}

export interface ImportReport {
  patientsAdded: number;
  /** Patients whose code already existed: their sessions join the existing patient. */
  patientsMatched: number;
  sessionsAdded: number;
  /** Sessions already on this device (same patient and start time). */
  sessionsSkipped: number;
}

export type ImportResult = { ok: true; report: ImportReport } | { ok: false; error: string };

/**
 * Add a backup to this device's data (nothing is overwritten). Records get new ids; patients
 * are matched by code and sessions already present are skipped, so importing twice is safe.
 */
export async function importAll(d: KneecareDB, json: unknown): Promise<ImportResult> {
  const parsed = backupSchema.safeParse(json);
  if (!parsed.success) {
    const issue = parsed.error.issues[0]!;
    const where = issue.path.length ? ` (${issue.path.join('.')})` : '';
    return { ok: false, error: `${issue.message}${where}` };
  }
  const file = parsed.data;
  let chunks: (Omit<SampleChunkRecord, 'id'> & { oldId: number })[];
  try {
    chunks = file.sampleChunks.map(({ id, data, ...c }) => ({
      ...c,
      oldId: id,
      data: base64ToBuffer(data),
    }));
  } catch {
    return { ok: false, error: 'Raw sample data in the file is damaged' };
  }

  const report: ImportReport = {
    patientsAdded: 0,
    patientsMatched: 0,
    sessionsAdded: 0,
    sessionsSkipped: 0,
  };

  await d.transaction(
    'rw',
    [d.patients, d.sessions, d.strides, d.sampleChunks, d.validationRuns],
    async () => {
      const patientIds = new Map<number, number>();
      for (const { id, ...p } of file.patients) {
        const existing = await d.patients.where('code').equals(p.code).first();
        if (existing) {
          patientIds.set(id, existing.id);
          report.patientsMatched++;
        } else {
          patientIds.set(id, await d.patients.add(p as PatientRecord));
          report.patientsAdded++;
        }
      }

      const sessionIds = new Map<number, number>();
      for (const { id, ...s } of file.sessions) {
        const patientId = s.patientId === null ? null : (patientIds.get(s.patientId) ?? null);
        const dup = await d.sessions
          .where('startedAt')
          .equals(s.startedAt)
          .filter((x) => x.patientId === patientId)
          .first();
        if (dup) {
          report.sessionsSkipped++;
          continue;
        }
        sessionIds.set(id, await d.sessions.add({ ...s, patientId } as unknown as SessionRecord));
        report.sessionsAdded++;
      }

      const remap = <T extends { id: number; sessionId: number }>(rows: readonly T[]) =>
        rows.flatMap(({ id: _id, ...r }) => {
          const sessionId = sessionIds.get(r.sessionId);
          return sessionId === undefined ? [] : [{ ...r, sessionId }];
        });
      await d.strides.bulkAdd(remap(file.strides) as unknown as StrideRecord[]);
      await d.validationRuns.bulkAdd(
        remap(file.validationRuns) as unknown as ValidationRunRecord[],
      );
      await d.sampleChunks.bulkAdd(
        chunks.flatMap(({ oldId: _old, ...c }) => {
          const sessionId = sessionIds.get(c.sessionId);
          return sessionId === undefined ? [] : [{ ...c, sessionId } as SampleChunkRecord];
        }),
      );
    },
  );
  return { ok: true, report };
}

/** File name for an export, e.g. kneecare-backup-2026-12-09.json */
export function backupFileName(now = new Date()): string {
  const pad = (n: number) => String(n).padStart(2, '0');
  return `kneecare-backup-${now.getFullYear()}-${pad(now.getMonth() + 1)}-${pad(now.getDate())}.json`;
}
