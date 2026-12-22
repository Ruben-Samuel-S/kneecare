import type { Page } from '@playwright/test';

/**
 * Fills the browser's database with one patient, three improving sessions and a validation
 * run, through the app's own modules (the dev server serves them). Open a page first.
 * `brace` marks the last session as recorded with the real brace (shows the backup reminder).
 * Returns the ids; reload or navigate to see the data.
 */
export async function seedData(
  page: Page,
  { brace = false } = {},
): Promise<{ patient: number; session: number }> {
  return page.evaluate(async (isBrace) => {
    const load = (path: string) => import(/* @vite-ignore */ path);
    const { db, createPatient, saveSession, saveValidationRun } = await load('/src/data/index.ts');
    const { sessionInput } = await load('/src/test/sessionFixtures.ts');
    const { DEFAULT_TARGETS } = await load('/src/core/protocol/index.ts');

    const made = await createPatient(db, {
      code: 'P-001',
      side: 'R',
      notes: 'ACL reconstruction, week 6',
      targets: { ...DEFAULT_TARGETS, swingMinDeg: 45 },
    });
    const patient = made.patient.id as number;
    let session = 0;
    for (const [i, pattern] of (['stiff-knee', 'mixed', 'normal'] as const).entries()) {
      session = await saveSession(
        db,
        sessionInput({
          patientId: patient,
          pattern,
          seconds: 60,
          seed: 5 + i,
          startedAt: Date.now() - (3 - i) * 3 * 86_400_000,
          targets: made.patient.targets,
        }),
      );
    }
    await saveValidationRun(db, session, 'kinovea', {
      n: 1300,
      mae: 2.1,
      rmse: 2.6,
      maxErr: 6.4,
      bias: 0.8,
      r2: 0.991,
      offsetMs: 1240,
      points: [],
    });
    if (isBrace) await db.sessions.update(session, { source: 'ble' });
    return { patient, session };
  }, brace);
}
