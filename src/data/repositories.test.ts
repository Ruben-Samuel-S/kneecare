import { CUE_MODE, DEFAULT_TARGETS } from '@/core/protocol';
import { sessionInput } from '@/test/sessionFixtures';
import { backupFileName, exportAll, importAll } from './backup';
import { createDb, type KneecareDB } from './db';
import { deleteValidationRun, listValidationRuns, saveValidationRun } from './validationRuns';
import { createPatient, deletePatient, suggestPatientCode, updatePatient } from './patients';
import {
  deleteSession,
  getSessionReport,
  listPatientSessions,
  loadSessionSamples,
  saveSession,
  toGaitCycleRecord,
  updateSessionNotes,
} from './sessions';

let d: KneecareDB;
let n = 0;

beforeEach(async () => {
  d = createDb(`repo-test-${++n}`);
  await d.open();
});

afterEach(async () => {
  await d.delete();
});

const input = (code: string, over: object = {}) => ({
  code,
  side: 'L' as const,
  notes: '',
  targets: DEFAULT_TARGETS,
  ...over,
});

async function addPatient(code: string) {
  const r = await createPatient(d, input(code));
  if (!r.ok) throw new Error('fixture');
  return r.patient;
}

describe('patients', () => {
  it('creates with an upper-case trimmed code and suggests the next free one', async () => {
    expect(await suggestPatientCode(d)).toBe('P-001');
    const r = await createPatient(d, input('  p-001 ', { notes: ' post-ACL ' }), 42);
    expect(r).toMatchObject({
      ok: true,
      patient: { code: 'P-001', notes: 'post-ACL', createdAt: 42 },
    });
    await addPatient('P-002');
    expect(await suggestPatientCode(d)).toBe('P-003');
  });

  it('rejects names, duplicates and targets out of range, per field', async () => {
    expect(await createPatient(d, input('John Smith'))).toMatchObject({
      ok: false,
      errors: { code: expect.stringMatching(/no spaces or names/) },
    });
    await addPatient('P-001');
    expect(await createPatient(d, input('p-001'))).toEqual({
      ok: false,
      errors: { code: 'P-001 is already in use' },
    });
    const bad = await createPatient(
      d,
      input('P-009', {
        targets: { ...DEFAULT_TARGETS, swingMinDeg: 90, hyperLimitDeg: -20, intensity: 4 },
      }),
    );
    expect(bad.ok).toBe(false);
    if (!bad.ok) {
      expect(bad.errors.swingMinDeg).toMatch(/70° or less/);
      expect(bad.errors.hyperLimitDeg).toMatch(/-10° or more/);
      expect(bad.errors.intensity).toMatch(/1 to 3/);
    }
  });

  it('updates targets, keeps the code unique and reports a missing patient', async () => {
    const p1 = await addPatient('P-001');
    await addPatient('P-002');
    const r = await updatePatient(
      d,
      p1.id,
      input('P-001', {
        side: 'R',
        targets: { ...DEFAULT_TARGETS, swingMinDeg: 50, cueMode: CUE_MODE.BOTH },
      }),
    );
    expect(r).toMatchObject({
      ok: true,
      patient: { id: p1.id, side: 'R', createdAt: p1.createdAt },
    });
    expect((await d.patients.get(p1.id))?.targets.swingMinDeg).toBe(50);
    expect(await updatePatient(d, p1.id, input('P-002'))).toMatchObject({ ok: false });
    expect(await updatePatient(d, 999, input('P-003'))).toMatchObject({
      ok: false,
      errors: { code: 'This patient no longer exists' },
    });
  });

  it('deleting a patient removes their sessions and everything under them', async () => {
    const p1 = await addPatient('P-001');
    const p2 = await addPatient('P-002');
    const s1 = await saveSession(d, sessionInput({ patientId: p1.id, seconds: 6 }));
    const s2 = await saveSession(d, sessionInput({ patientId: p2.id, seconds: 6 }));
    await d.validationRuns.add({ sessionId: s1, refSource: 'goniometer' } as never);
    await deletePatient(d, p1.id);
    expect(await d.patients.count()).toBe(1);
    expect(await d.sessions.toCollection().primaryKeys()).toEqual([s2]);
    expect(await d.strides.where('sessionId').equals(s1).count()).toBe(0);
    expect(await d.sampleChunks.where('sessionId').equals(s1).count()).toBe(0);
    expect(await d.validationRuns.count()).toBe(0);
    expect(await d.strides.where('sessionId').equals(s2).count()).toBeGreaterThan(0);
  });
});

describe('sessions', () => {
  it('saves a stopped session and reads back its report, strides and raw samples', async () => {
    const p = await addPatient('P-001');
    const first = sessionInput({ patientId: p.id, startedAt: 1000, seed: 3 });
    const second = sessionInput({
      patientId: p.id,
      startedAt: 5000,
      pattern: 'stiff-knee',
      seed: 4,
    });
    const id1 = await saveSession(d, first);
    const id2 = await saveSession(d, second);
    await saveSession(d, sessionInput({ patientId: null, startedAt: 3000 }));

    const report = await getSessionReport(d, id2);
    expect(report).not.toBeNull();
    const { session, patient, strides, previous } = report!;
    expect(patient?.code).toBe('P-001');
    expect(previous?.id).toBe(id1);
    expect(session).toMatchObject({
      source: 'demo',
      deviceName: 'SKO-Brace-DEMO',
      sampleCount: second.sampleCount,
      t0: second.chunks[0]!.tStart,
      notes: '',
    });
    expect(session.summary?.stiffKneeCount).toBeGreaterThan(0);
    expect(session.faults.length).toBe(second.faults.length);
    expect(session.gaitCycle?.mean).toHaveLength(101);
    expect(strides.map((s) => s.idx)).toEqual(second.strides.map((s) => s.idx));

    const { samples, bad } = await loadSessionSamples(d, id2);
    expect(bad).toBe(0);
    expect(samples).toHaveLength(second.sampleCount);

    expect((await getSessionReport(d, id1))?.previous).toBeNull();
    expect(await getSessionReport(d, 999)).toBeNull();
    expect((await listPatientSessions(d, p.id)).map((s) => s.id)).toEqual([id1, id2]);
  });

  it('a session without a patient has no previous session; notes and delete work', async () => {
    const id = await saveSession(d, sessionInput({ seconds: 6 }));
    expect((await getSessionReport(d, id))?.previous).toBeNull();
    await updateSessionNotes(d, id, 'Walked with a stick');
    expect((await d.sessions.get(id))?.notes).toBe('Walked with a stick');
    await deleteSession(d, id);
    expect(await d.sessions.count()).toBe(0);
    expect(await d.strides.count()).toBe(0);
    expect(await d.sampleChunks.count()).toBe(0);
  });

  it('stores the gait cycle rounded, or null without strides', () => {
    expect(
      toGaitCycleRecord({ mean: new Float64Array(0), sd: new Float64Array(0), n: 0 }),
    ).toBeNull();
    expect(
      toGaitCycleRecord({
        mean: Float64Array.of(1.234, 5.678),
        sd: Float64Array.of(0.111, 0),
        n: 3,
      }),
    ).toEqual({ mean: [1.23, 5.68], sd: [0.11, 0], n: 3 });
  });
});

describe('validation runs', () => {
  const result = {
    n: 12,
    mae: 2,
    rmse: 2.4,
    maxErr: 5,
    bias: -0.5,
    r2: 0.97,
    offsetMs: 240,
    points: [],
  };

  it('saves the numbers, lists them newest first with the patient code, and deletes', async () => {
    const p = await addPatient('P-001');
    const s1 = await saveSession(d, sessionInput({ patientId: p.id, seconds: 4 }));
    const s2 = await saveSession(d, sessionInput({ seconds: 4, startedAt: 99 }));
    const first = await saveValidationRun(d, s1, 'kinovea', result, 10);
    await saveValidationRun(d, s2, 'goniometer', { ...result, r2: NaN }, 20);

    const runs = await listValidationRuns(d);
    expect(runs).toHaveLength(2);
    expect(runs[0]).toMatchObject({ patientCode: null, sessionStartedAt: 99, r2: null });
    expect(runs[1]).toMatchObject({
      patientCode: 'P-001',
      refSource: 'kinovea',
      offsetMs: 240,
      mae: 2,
      bias: -0.5,
      r2: 0.97,
      n: 12,
    });
    expect(runs[1]).not.toHaveProperty('points');
    await deleteValidationRun(d, first);
    expect(await listValidationRuns(d)).toHaveLength(1);
  });

  it('refuses a run without points or without a session', async () => {
    const id = await saveSession(d, sessionInput({ seconds: 4 }));
    await expect(saveValidationRun(d, id, 'kinovea', { ...result, n: 0 })).rejects.toThrow(
      /no reference point overlaps/,
    );
    await expect(saveValidationRun(d, 999, 'kinovea', result)).rejects.toThrow(/no longer exists/);
  });
});

describe('backup', () => {
  it('exports everything and imports into another device without duplicates', async () => {
    const p = await addPatient('P-001');
    const id = await saveSession(d, sessionInput({ patientId: p.id, seconds: 8 }));
    await d.validationRuns.add({ sessionId: id, refSource: 'kinovea', createdAt: 5 } as never);
    const file = JSON.parse(JSON.stringify(await exportAll(d, 77)));
    expect(file).toMatchObject({ format: 'kneecare-backup', version: 1, exportedAt: 77 });
    expect(typeof file.sampleChunks[0].data).toBe('string');

    const other = createDb(`repo-test-other-${n}`);
    await other.open();
    try {
      await other.patients.add({ ...input('P-001'), createdAt: 1 } as never);
      const r = await importAll(other, file);
      expect(r).toEqual({
        ok: true,
        report: { patientsAdded: 0, patientsMatched: 1, sessionsAdded: 1, sessionsSkipped: 0 },
      });
      const [session] = await other.sessions.toArray();
      const existing = await other.patients.where('code').equals('P-001').first();
      expect(session!.patientId).toBe(existing!.id);
      expect(await other.strides.count()).toBe(await d.strides.count());
      expect(await other.validationRuns.count()).toBe(1);
      const back = await loadSessionSamples(other, session!.id);
      expect(back.samples).toHaveLength((await loadSessionSamples(d, id)).samples.length);

      // importing the same file again changes nothing
      expect(await importAll(other, file)).toMatchObject({
        ok: true,
        report: { sessionsAdded: 0, sessionsSkipped: 1 },
      });
      expect(await other.sessions.count()).toBe(1);
    } finally {
      await other.delete();
    }
  });

  it('rejects files that are not a valid backup', async () => {
    expect(await importAll(d, { hello: 1 })).toEqual({
      ok: false,
      error: 'This is not a KNEECARE backup file (format)',
    });
    const file = JSON.parse(JSON.stringify(await exportAll(d)));
    expect(await importAll(d, { ...file, version: 2 })).toMatchObject({
      ok: false,
      error: expect.stringMatching(/newer app version/),
    });
    const p = await addPatient('P-001');
    await saveSession(d, sessionInput({ patientId: p.id, seconds: 4 }));
    const full = JSON.parse(JSON.stringify(await exportAll(d)));
    full.sampleChunks[0].data = '%%% not base64 %%%';
    expect(await importAll(d, full)).toEqual({
      ok: false,
      error: 'Raw sample data in the file is damaged',
    });
  });

  it('names the file by date', () => {
    expect(backupFileName(new Date(2026, 0, 5))).toBe('kneecare-backup-2026-01-05.json');
  });
});
