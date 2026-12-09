import { DEFAULT_TARGETS } from '@/core/protocol';
import type { SessionSummary } from '@/core/analysis';
import { createDb, type KneecareDB } from './db';
import { clearAllData, getHomeStats, getRecentSessions, listPatients } from './queries';

const DAY = 24 * 3600 * 1000;
const NOW = Date.UTC(2026, 11, 9, 12);

function summary(strideCount: number, faultRatePct: number | null = 0): SessionSummary {
  return {
    durationS: 120,
    strideCount,
    totalStrides: strideCount,
    meanCadence: 96,
    meanPeakSwingDeg: 60,
    sdPeakSwingDeg: 2,
    meanMinStanceDeg: 2,
    meanRomDeg: 60,
    meanStancePct: 60,
    stiffKneeCount: 0,
    hyperextensionCount: 0,
    faultRatePct,
  };
}

let d: KneecareDB;
let n = 0;

beforeEach(async () => {
  d = createDb(`test-${++n}`);
  await d.open();
});

afterEach(async () => {
  await d.delete();
});

async function seed() {
  const p1 = await d.patients.add({
    code: 'P-001',
    side: 'L',
    notes: '',
    targets: DEFAULT_TARGETS,
    createdAt: NOW - 30 * DAY,
  } as never);
  await d.patients.add({
    code: 'P-002',
    side: 'R',
    notes: '',
    targets: DEFAULT_TARGETS,
    createdAt: NOW - DAY,
  } as never);
  const base = { fw: null, calibration: null, targetsUsed: DEFAULT_TARGETS, notes: '' };
  await d.sessions.bulkAdd([
    {
      ...base,
      patientId: p1,
      startedAt: NOW - 10 * DAY,
      endedAt: null,
      source: 'ble',
      summary: summary(50),
    },
    {
      ...base,
      patientId: p1,
      startedAt: NOW - 2 * DAY,
      endedAt: null,
      source: 'ble',
      summary: summary(80, 12.5),
    },
    {
      ...base,
      patientId: null,
      startedAt: NOW - DAY,
      endedAt: NOW - DAY + 90_000,
      source: 'demo',
      summary: null,
    },
  ] as never);
}

describe('data queries', () => {
  it('home stats count patients, sessions and strides in the last 7 days', async () => {
    expect(await getHomeStats(d, NOW)).toEqual({ patients: 0, sessions: 0, stridesThisWeek: 0 });
    await seed();
    expect(await getHomeStats(d, NOW)).toEqual({ patients: 2, sessions: 3, stridesThisWeek: 80 });
  });

  it('recent sessions are newest first with patient codes', async () => {
    await seed();
    const rows = await getRecentSessions(d, 2);
    expect(rows).toHaveLength(2);
    expect(rows[0]).toMatchObject({
      patientCode: null,
      durationS: 90,
      strides: null,
      source: 'demo',
    });
    expect(rows[1]).toMatchObject({ patientCode: 'P-001', strides: 80, faultRatePct: 12.5 });
  });

  it('lists patients newest first and clears everything', async () => {
    await seed();
    expect((await listPatients(d)).map((p) => p.code)).toEqual(['P-002', 'P-001']);
    await clearAllData(d);
    expect(await getHomeStats(d, NOW)).toEqual({ patients: 0, sessions: 0, stridesThisWeek: 0 });
  });

  it('patient codes are unique', async () => {
    await seed();
    await expect(
      d.patients.add({
        code: 'P-001',
        side: 'L',
        notes: '',
        targets: DEFAULT_TARGETS,
        createdAt: NOW,
      } as never),
    ).rejects.toThrow();
  });
});
