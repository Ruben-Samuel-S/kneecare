import type { ValidationResult } from '@/core/analysis';
import type { KneecareDB, ValidationRunRecord } from './db';

export type ReferenceSource = ValidationRunRecord['refSource'];

/** Store the numbers of one comparison (plan 3.7). Returns its id. */
export async function saveValidationRun(
  d: KneecareDB,
  sessionId: number,
  refSource: ReferenceSource,
  r: ValidationResult,
  now = Date.now(),
): Promise<number> {
  if (r.n === 0) throw new Error('Nothing to save: no reference point overlaps the recording');
  return d.transaction('rw', [d.sessions, d.validationRuns], async () => {
    if (!(await d.sessions.get(sessionId))) throw new Error('This session no longer exists');
    return d.validationRuns.add({
      sessionId,
      refSource,
      offsetMs: r.offsetMs,
      mae: r.mae,
      rmse: r.rmse,
      maxErr: r.maxErr,
      bias: r.bias,
      r2: Number.isFinite(r.r2) ? r.r2 : null,
      n: r.n,
      createdAt: now,
    } as ValidationRunRecord);
  });
}

export interface ValidationRunRow extends ValidationRunRecord {
  patientCode: string | null;
  sessionStartedAt: number | null;
}

/** Saved runs, newest first, with their session's date and patient code. */
export async function listValidationRuns(d: KneecareDB): Promise<ValidationRunRow[]> {
  const runs = await d.validationRuns.orderBy('createdAt').reverse().toArray();
  const sessions = await d.sessions.bulkGet([...new Set(runs.map((r) => r.sessionId))]);
  const byId = new Map(sessions.flatMap((s) => (s ? [[s.id, s] as const] : [])));
  const codes = new Map((await d.patients.toArray()).map((p) => [p.id, p.code]));
  return runs.map((r) => {
    const s = byId.get(r.sessionId);
    return {
      ...r,
      sessionStartedAt: s?.startedAt ?? null,
      patientCode: s?.patientId == null ? null : (codes.get(s.patientId) ?? null),
    };
  });
}

export async function deleteValidationRun(d: KneecareDB, id: number): Promise<void> {
  await d.validationRuns.delete(id);
}
