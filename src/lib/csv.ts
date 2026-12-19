import type { StrideMetrics } from '@/core/analysis';

/** One CSV field: quoted when it holds a comma, quote or line break. */
export function csvField(v: string | number | boolean | null | undefined): string {
  if (v === null || v === undefined) return '';
  const s = typeof v === 'number' ? (Number.isFinite(v) ? String(v) : '') : String(v);
  return /[",\r\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
}

export function toCsv(header: readonly string[], rows: readonly (readonly unknown[])[]): string {
  const line = (r: readonly unknown[]) =>
    r.map((v) => csvField(v as string | number | boolean | null)).join(',');
  return [line(header), ...rows.map(line)].join('\n') + '\n';
}

export const STRIDE_CSV_COLUMNS = [
  'stride',
  't_start_s',
  't_end_s',
  'stride_time_s',
  'cadence_steps_min',
  'peak_swing_deg',
  'min_stance_deg',
  'rom_deg',
  'stance_pct',
  'swing_pct',
  'valid',
  'faults',
] as const;

const r = (x: number | null, d: number) => (x === null ? null : Number(x.toFixed(d)));

/** Strides as CSV, times in seconds from `t0` (the session's first sample). */
export function stridesToCsv(strides: readonly StrideMetrics[], t0: number): string {
  return toCsv(
    STRIDE_CSV_COLUMNS,
    strides.map((s) => [
      s.idx + 1,
      r((s.tStart - t0) / 1000, 3),
      r((s.tEnd - t0) / 1000, 3),
      r(s.strideTimeS, 3),
      r(s.cadence, 1),
      r(s.peakSwingDeg, 2),
      r(s.minStanceDeg, 2),
      r(s.romDeg, 2),
      r(s.stancePct, 1),
      r(s.swingPct, 1),
      s.valid ? 1 : 0,
      s.faults.join(' '),
    ]),
  );
}

/** File-name-safe stem, e.g. "kneecare-P-001-2026-12-09-1430". */
export function sessionFileStem(code: string | null, startedAt: number): string {
  const d = new Date(startedAt);
  const pad = (n: number) => String(n).padStart(2, '0');
  const date = `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}-${pad(d.getHours())}${pad(d.getMinutes())}`;
  return `kneecare-${code ?? 'no-patient'}-${date}`;
}
