import type { KneecareDB, PatientRecord } from './db';
import { patientInputSchema, type PatientData, type PatientInput } from './schemas';

/** Form fields an error can belong to (target errors name the target). */
export type PatientField =
  'code' | 'side' | 'notes' | 'swingMinDeg' | 'hyperLimitDeg' | 'cueMode' | 'intensity';

export type PatientResult =
  | { ok: true; patient: PatientRecord }
  | { ok: false; errors: Partial<Record<PatientField, string>> };

function validate(
  input: PatientInput,
): { ok: true; data: PatientData } | Extract<PatientResult, { ok: false }> {
  const r = patientInputSchema.safeParse(input);
  if (r.success) return { ok: true, data: r.data };
  const errors: Extract<PatientResult, { ok: false }>['errors'] = {};
  for (const issue of r.error.issues) {
    const key = (issue.path[0] === 'targets' ? issue.path[1] : issue.path[0]) as PatientField;
    errors[key] ??= issue.message;
  }
  return { ok: false, errors };
}

async function codeTaken(d: KneecareDB, code: string, exceptId?: number): Promise<boolean> {
  const other = await d.patients.where('code').equals(code).first();
  return !!other && other.id !== exceptId;
}

/** Add a patient. Codes are stored upper-case and must be unique. */
export async function createPatient(
  d: KneecareDB,
  input: PatientInput,
  now = Date.now(),
): Promise<PatientResult> {
  const v = validate(input);
  if (!v.ok) return v;
  if (await codeTaken(d, v.data.code)) {
    return { ok: false, errors: { code: `${v.data.code} is already in use` } };
  }
  const id = await d.patients.add({ ...v.data, createdAt: now } as PatientRecord);
  return { ok: true, patient: { ...v.data, id, createdAt: now } };
}

export async function updatePatient(
  d: KneecareDB,
  id: number,
  input: PatientInput,
): Promise<PatientResult> {
  const v = validate(input);
  if (!v.ok) return v;
  const existing = await d.patients.get(id);
  if (!existing) return { ok: false, errors: { code: 'This patient no longer exists' } };
  if (await codeTaken(d, v.data.code, id)) {
    return { ok: false, errors: { code: `${v.data.code} is already in use` } };
  }
  const patient: PatientRecord = { ...existing, ...v.data };
  await d.patients.put(patient);
  return { ok: true, patient };
}

/** Delete a patient and every session recorded for them. */
export async function deletePatient(d: KneecareDB, id: number): Promise<void> {
  await d.transaction(
    'rw',
    [d.patients, d.sessions, d.strides, d.sampleChunks, d.validationRuns],
    async () => {
      const ids = (await d.sessions.where('patientId').equals(id).primaryKeys()) as number[];
      await Promise.all([
        d.strides.where('sessionId').anyOf(ids).delete(),
        d.sampleChunks.where('sessionId').anyOf(ids).delete(),
        d.validationRuns.where('sessionId').anyOf(ids).delete(),
        d.sessions.bulkDelete(ids),
        d.patients.delete(id),
      ]);
    },
  );
}

/** Next free code in the P-001 series (suggested in the New patient dialog). */
export async function suggestPatientCode(d: KneecareDB): Promise<string> {
  const codes = new Set(await d.patients.orderBy('code').keys());
  for (let n = 1; ; n++) {
    const code = `P-${String(n).padStart(3, '0')}`;
    if (!codes.has(code)) return code;
  }
}
