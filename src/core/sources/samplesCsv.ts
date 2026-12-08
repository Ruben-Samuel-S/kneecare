import { PHASE, type GaitPhase, type Sample } from '@/core/protocol';

/**
 * CSV import/export of samples, for ReplaySource and the raw-sample export.
 *
 * Export columns (canonical): seq,t_ms,knee_deg,thigh_deg,shank_deg,gyro_dps,phase,events,
 * fsr_heel,fsr_fore,flags,battery
 *
 * Import is lenient so Serial logs from the hardware track also work:
 * - delimiter: comma, semicolon or tab; lines starting with # are comments
 * - header names are case-insensitive; "Knee (deg)" is read as knee_deg
 * - time: t_ms | time_ms | timestamp_ms | ms | t (ms), or t_s | time_s | seconds (s)
 * - angles: knee_deg | knee, thigh_deg | thigh, shank_deg | shank
 * - knee may be missing if thigh and shank are present (knee = thigh − shank)
 * - gyro_dps | shank_gyro_dps | gyro may be missing: then it is derived from the shank angle
 * - other columns are optional and default to 0 (battery 100)
 */

export const SAMPLE_CSV_COLUMNS = [
  'seq',
  't_ms',
  'knee_deg',
  'thigh_deg',
  'shank_deg',
  'gyro_dps',
  'phase',
  'events',
  'fsr_heel',
  'fsr_fore',
  'flags',
  'battery',
] as const;

export function samplesToCsv(samples: readonly Sample[]): string {
  const lines = [SAMPLE_CSV_COLUMNS.join(',')];
  for (const s of samples) {
    lines.push(
      [
        s.seq,
        s.t,
        s.knee.toFixed(2),
        s.thigh.toFixed(2),
        s.shank.toFixed(2),
        s.gyro.toFixed(1),
        s.phase,
        s.events,
        Math.round(s.fsrHeel),
        Math.round(s.fsrFore),
        s.flags,
        s.battery,
      ].join(','),
    );
  }
  return lines.join('\n') + '\n';
}

export type SamplesCsvResult =
  | { ok: true; samples: Sample[]; skippedRows: number; warnings: string[] }
  | { ok: false; error: string };

const TIME_MS = ['t_ms', 'time_ms', 'timestamp_ms', 'ms', 't'];
const TIME_S = ['t_s', 'time_s', 'seconds', 'sec'];
const ALIASES: Record<string, string[]> = {
  seq: ['seq', 'sequence'],
  knee: ['knee_deg', 'knee', 'knee_angle', 'knee_angle_deg'],
  thigh: ['thigh_deg', 'thigh', 'thigh_angle'],
  shank: ['shank_deg', 'shank', 'shank_angle'],
  gyro: ['gyro_dps', 'shank_gyro_dps', 'gyro', 'shank_gyro'],
  phase: ['phase'],
  events: ['events'],
  fsrHeel: ['fsr_heel'],
  fsrFore: ['fsr_fore'],
  flags: ['flags'],
  battery: ['battery', 'battery_pct'],
};

const normalise = (h: string) =>
  h
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '_')
    .replace(/^_+|_+$/g, '');

function detectDelimiter(line: string): string {
  const counts = [',', ';', '\t'].map((d) => [d, line.split(d).length - 1] as const);
  counts.sort((a, b) => b[1] - a[1]);
  return counts[0]![1] > 0 ? counts[0]![0] : ',';
}

/** Parse samples from CSV text. Never throws. */
export function parseSamplesCsv(text: string): SamplesCsvResult {
  const lines = text
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter((l) => l.length > 0 && !l.startsWith('#'));
  if (lines.length === 0) return { ok: false, error: 'The file is empty.' };

  const delim = detectDelimiter(lines[0]!);
  const header = lines[0]!.split(delim).map(normalise);
  if (header.every((h) => /^-?[0-9_]+$/.test(h))) {
    return { ok: false, error: 'The first line must be a header row (for example t_ms,knee_deg).' };
  }

  const find = (names: string[]) => header.findIndex((h) => names.includes(h));
  let timeCol = find(TIME_MS);
  let timeScale = 1;
  if (timeCol < 0) {
    timeCol = find(TIME_S);
    timeScale = 1000;
  }
  if (timeCol < 0) {
    return {
      ok: false,
      error: `No time column. Use one of: ${[...TIME_MS, ...TIME_S].join(', ')}.`,
    };
  }

  const col: Record<string, number> = {};
  for (const [key, names] of Object.entries(ALIASES)) col[key] = find(names);
  const hasKnee = col.knee! >= 0;
  const hasSegments = col.thigh! >= 0 && col.shank! >= 0;
  if (!hasKnee && !hasSegments) {
    return {
      ok: false,
      error: 'No angle columns. Need knee_deg, or both thigh_deg and shank_deg.',
    };
  }

  const warnings: string[] = [];
  const samples: Sample[] = [];
  let skipped = 0;

  for (let r = 1; r < lines.length; r++) {
    const cells = lines[r]!.split(delim);
    const num = (c: number | undefined, fallback: number): number => {
      if (c === undefined || c < 0) return fallback;
      const cell = cells[c]?.trim();
      if (cell === undefined || cell === '') return fallback;
      const v = Number(cell);
      return Number.isFinite(v) ? v : NaN;
    };

    const t = num(timeCol, NaN) * timeScale;
    const thigh = num(col.thigh, 0);
    const shank = num(col.shank, 0);
    const knee = hasKnee ? num(col.knee, NaN) : thigh - shank;
    if (!Number.isFinite(t) || !Number.isFinite(knee) || Number.isNaN(thigh + shank)) {
      skipped++;
      continue;
    }
    const phaseRaw = Math.round(num(col.phase, 0));
    samples.push({
      seq: Math.round(num(col.seq, samples.length)) & 0xffff,
      t,
      knee,
      thigh,
      shank,
      gyro: num(col.gyro, 0),
      phase: (phaseRaw >= 0 && phaseRaw <= 2 ? phaseRaw : PHASE.UNKNOWN) as GaitPhase,
      events: Math.round(num(col.events, 0)) & 0x0f,
      fsrHeel: num(col.fsrHeel, 0),
      fsrFore: num(col.fsrFore, 0),
      flags: Math.round(num(col.flags, 0)) & 0x1f,
      battery: Math.min(100, Math.max(0, Math.round(num(col.battery, 100)))),
    });
  }

  if (samples.length === 0) return { ok: false, error: 'No valid data rows.' };
  if (skipped > 0) warnings.push(`${skipped} row(s) skipped because of missing or bad numbers.`);

  if (samples.some((s, i) => i > 0 && s.t < samples[i - 1]!.t)) {
    samples.sort((a, b) => a.t - b.t);
    warnings.push('Rows were not in time order and have been sorted.');
  }

  if (col.gyro! < 0 && hasSegments) {
    deriveShankGyro(samples);
    warnings.push('No gyro column: shank angular velocity was derived from the shank angle.');
  }

  return { ok: true, samples, skippedRows: skipped, warnings };
}

/** Central-difference shank angular velocity (deg/s), in place. */
function deriveShankGyro(samples: Sample[]): void {
  const n = samples.length;
  if (n < 2) return;
  for (let i = 0; i < n; i++) {
    const a = samples[Math.max(0, i - 1)]!;
    const b = samples[Math.min(n - 1, i + 1)]!;
    const dt = (b.t - a.t) / 1000;
    samples[i]!.gyro = dt > 0 ? (b.shank - a.shank) / dt : 0;
  }
}
