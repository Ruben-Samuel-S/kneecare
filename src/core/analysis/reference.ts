import { z } from 'zod';
import { median } from './stats';
import type { Series } from './validation';

/**
 * Reference data for the validation tool (plan 3.7): a Kinovea CSV (time, angle) or
 * goniometer readings typed into a table. Every value is checked with Zod; nothing throws.
 */

export interface ReferencePoint {
  /** ms */
  t: number;
  angle: number;
}

/** flexion: straight leg = 0°. included: angle between the segments, straight leg = 180°. */
export type AngleConvention = 'flexion' | 'included';
export type TimeUnit = 's' | 'ms';

const csvPointSchema = z.object({
  t: z.number(), // finite by default; Kinovea times can be negative (custom time origin)
  angle: z.number().min(-180).max(360),
});

export type ReferenceCsvResult =
  | {
      ok: true;
      points: ReferencePoint[];
      /** How times were read; `guessed` when neither the file nor the user said. */
      unit: TimeUnit | 'timecode';
      guessed: boolean;
      /** What the values look like: a median above 90° means the included angle. */
      convention: AngleConvention;
      skippedRows: number;
      warnings: string[];
    }
  | { ok: false; error: string };

/** "1.5" (or "1,5" when `comma`) → 1.5; anything else → NaN. */
function toNumber(cell: string, comma: boolean): number {
  const c = (comma ? cell.replace(',', '.') : cell).replace(/°$/, '').trim();
  return /^[+-]?(\d+\.?\d*|\.\d+)(e[+-]?\d+)?$/i.test(c) ? Number(c) : NaN;
}

/** "h:mm:ss:cc", "h:mm:ss.fff" or "mm:ss.fff" → ms; NaN if it is not a time code. */
export function parseTimecode(text: string): number {
  const m = /^(-)?(?:(\d+):)?(\d{1,2}):(\d{1,2})(?:[:.,](\d{1,3}))?$/.exec(text.trim());
  if (!m) return NaN;
  const [, neg, h = '0', min, s, frac = ''] = m;
  const ms = (Number(h) * 3600 + Number(min) * 60 + Number(s)) * 1000;
  return (neg ? -1 : 1) * (ms + (frac ? Number(`0.${frac}`) * 1000 : 0));
}

const isTimeHeader = (h: string) => /^(t|ms|s|sec)$|time|second|(^|_)t_m?s$/.test(h);

/** Best angle column: a knee column, then one named angle, then degrees. */
function angleColumn(header: string[], timeCol: number): number {
  for (const re of [/knee/, /angle/, /deg|value/]) {
    const i = header.findIndex((h, k) => k !== timeCol && re.test(h));
    if (i >= 0) return i;
  }
  return -1;
}

/** Parse reference CSV text. `unit` overrides what the file says for plain-number times. */
export function parseReferenceCsv(text: string, unit?: TimeUnit): ReferenceCsvResult {
  const lines = text
    .replace(/^\uFEFF/, '')
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter((l) => l && !l.startsWith('#'));
  if (!lines.length) return { ok: false, error: 'The file is empty.' };

  const delim = [';', '\t'].find((d) => lines.some((l) => l.includes(d))) ?? ',';
  const comma = delim !== ','; // semicolon and tab files may use decimal commas
  const rows = lines.map((l) => l.split(delim).map((c) => c.trim().replace(/^"(.*)"$/, '$1')));
  const isValue = (c: string) =>
    Number.isFinite(toNumber(c, comma)) || Number.isFinite(parseTimecode(c));
  const firstData = rows.findIndex((r) => r.filter(isValue).length >= 2);
  if (firstData < 0) {
    return { ok: false, error: 'No rows with a time and an angle. Expected two columns.' };
  }

  const warnings: string[] = [];
  const header = (rows[firstData - 1] ?? []).map((h) =>
    h
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '_')
      .replace(/^_+|_+$/g, ''),
  );
  const headerTime = header.findIndex(isTimeHeader);
  const timeCol = headerTime >= 0 ? headerTime : 0;
  let angleCol = angleColumn(header, timeCol);
  if (angleCol < 0) {
    angleCol = timeCol === 0 ? 1 : 0;
    if (rows[firstData]!.length > 2) {
      warnings.push(`Several columns and none named "angle": using column ${angleCol + 1}.`);
    }
  }

  const raw: { time: number; angle: number }[] = [];
  let timecodes = false;
  let skipped = 0;
  for (const r of rows.slice(firstData)) {
    const cell = r[timeCol] ?? '';
    const plain = toNumber(cell, comma);
    const time = Number.isFinite(plain) ? plain : parseTimecode(cell);
    if (!Number.isFinite(plain) && Number.isFinite(time)) timecodes = true;
    const p = csvPointSchema.safeParse({ t: time, angle: toNumber(r[angleCol] ?? '', comma) });
    if (p.success) raw.push({ time: p.data.t, angle: p.data.angle });
    else skipped++;
  }
  if (raw.length < 2) {
    return { ok: false, error: 'Fewer than two usable rows (angles must be −180° to 360°).' };
  }

  raw.sort((a, b) => a.time - b.time);
  const unique = raw.filter((p, i) => i === 0 || p.time > raw[i - 1]!.time);
  if (unique.length < 2) return { ok: false, error: 'All rows have the same time.' };
  skipped += raw.length - unique.length;

  // Unit: the user's choice, else the header, else the spacing (video frames are ~33 ms).
  const name = headerTime >= 0 ? header[headerTime]! : '';
  const named: TimeUnit | undefined = /(^|_)(ms|msec|milliseconds?)$/.test(name)
    ? 'ms'
    : /(^|_)(s|sec|seconds?)$/.test(name)
      ? 's'
      : undefined;
  const step = median(unique.slice(1).map((p, i) => p.time - unique[i]!.time));
  const used: TimeUnit | 'timecode' = timecodes
    ? 'timecode'
    : (unit ?? named ?? (step >= 2 ? 'ms' : 's'));
  const guessed = !timecodes && !unit && !named;
  const scale = used === 's' ? 1000 : 1;

  if (skipped) warnings.push(`${skipped} row${skipped === 1 ? '' : 's'} skipped (not usable).`);
  return {
    ok: true,
    points: unique.map((p) => ({ t: p.time * scale, angle: p.angle })),
    unit: used,
    guessed,
    convention: median(unique.map((p) => p.angle)) > 90 ? 'included' : 'flexion',
    skippedRows: skipped,
    warnings,
  };
}

// --- Goniometer table --------------------------------------------------------------------

/** One table row as typed: time in seconds from the start of the recording, flexion in deg. */
export interface ManualRow {
  time: string;
  angle: string;
}

const typedNumber = (what: string) =>
  z
    .string()
    .trim()
    .min(1, `Enter ${what}`)
    .transform((v) => toNumber(v, true))
    .refine((v) => Number.isFinite(v), 'Enter a number');

export const manualRowSchema = z.object({
  time: typedNumber('a time').pipe(z.number().min(0, 'Time starts at 0 s')),
  angle: typedNumber('an angle').pipe(
    z.number().min(-30, 'Angle must be −30° or more').max(160, 'Angle must be 160° or less'),
  ),
});

export type ManualRowErrors = Partial<Record<keyof ManualRow, string>>;

export interface ManualRowsResult {
  /** Valid rows, in time order. */
  points: ReferencePoint[];
  /** One entry per row; null when the row is valid or empty. */
  errors: (ManualRowErrors | null)[];
}

/** Check the goniometer table. Empty rows are ignored, invalid ones are left out and reported. */
export function parseManualRows(rows: readonly ManualRow[]): ManualRowsResult {
  const points: ReferencePoint[] = [];
  const seen = new Set<number>();
  const errors = rows.map((row): ManualRowErrors | null => {
    if (!row.time.trim() && !row.angle.trim()) return null;
    const r = manualRowSchema.safeParse(row);
    if (!r.success) {
      const e: ManualRowErrors = {};
      for (const i of r.error.issues) e[i.path[0] as keyof ManualRow] ??= i.message;
      return e;
    }
    const t = r.data.time * 1000;
    if (seen.has(t)) return { time: 'This time is already in the table' };
    seen.add(t);
    points.push({ t, angle: r.data.angle });
    return null;
  });
  points.sort((a, b) => a.t - b.t);
  return { points, errors };
}

/**
 * Points → series in the app's convention (flexion, straight = 0°). `fromZero` restarts the
 * clock at the first point: a video's own start time means nothing to the brace.
 */
export function referenceSeries(
  points: readonly ReferencePoint[],
  opts: { convention?: AngleConvention; fromZero?: boolean } = {},
): Series {
  const t0 = opts.fromZero ? (points[0]?.t ?? 0) : 0;
  const included = opts.convention === 'included';
  return {
    t: points.map((p) => p.t - t0),
    y: points.map((p) => (included ? 180 - p.angle : p.angle)),
  };
}
