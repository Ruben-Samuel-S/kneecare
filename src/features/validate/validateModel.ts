import type { ComparedPoint, ManualRow, Series, ValidationResult } from '@/core/analysis';
import { toCsv } from '@/lib/csv';

/** Most points drawn in one chart. The numbers always use every point. */
export const MAX_DRAWN = 800;
/** Up to this many reference points are drawn as dots instead of a line. */
export const SPARSE_POINTS = 60;
/** The overlay shows this much of a dense (video) reference, so single strides are readable. */
export const OVERLAY_WINDOW_MS = 12_000;

export const EMPTY_ROW: ManualRow = { time: '', angle: '' };

/** At most `max` evenly spaced items. */
export function thinOut<T>(items: readonly T[], max = MAX_DRAWN): T[] {
  const k = Math.ceil(items.length / max);
  return k <= 1 ? [...items] : items.filter((_, i) => i % k === 0);
}

export interface OverlayRow {
  /** Seconds from the start of the brace recording. */
  t: number;
  /** null breaks the line (a pause in the recording). */
  brace?: number | null;
  /** Not `ref`: Recharts spreads rows onto its dots, and React would take it as a ref. */
  reference?: number;
}

/**
 * Brace curve and shifted reference on the brace's clock, for judging the alignment by eye.
 * A dense reference shows its first seconds of overlap; a sparse one shows every reading.
 */
export function overlayRows(
  brace: Series,
  ref: Series,
  offsetMs: number,
): { brace: OverlayRow[]; ref: OverlayRow[] } {
  const bn = brace.t.length;
  const rn = ref.t.length;
  if (!bn || !rn) return { brace: [], ref: [] };
  const dense = rn > SPARSE_POINTS;
  const pad = dense ? 0 : 1000;
  const end = brace.t[bn - 1]!;
  const from = Math.min(Math.max(ref.t[0]! + offsetMs, 0), end) - pad;
  const last = ref.t[rn - 1]! + offsetMs + pad;
  const to = dense ? Math.min(last, from + OVERLAY_WINDOW_MS) : last;

  const curve: OverlayRow[] = [];
  const gaps: OverlayRow[] = [];
  for (let i = 0; i < bn; i++) {
    const t = brace.t[i]!;
    if (t < from || t > to) continue;
    const before = brace.t[i - 1];
    if (curve.length && before !== undefined && t - before > (brace.maxGapMs ?? Infinity)) {
      gaps.push({ t: (before + 1) / 1000, brace: null });
    }
    curve.push({ t: t / 1000, brace: brace.y[i]! });
  }
  const points: OverlayRow[] = [];
  for (let i = 0; i < rn; i++) {
    const t = ref.t[i]! + offsetMs;
    if (t >= from && t <= to) points.push({ t: t / 1000, reference: ref.y[i]! });
  }
  return {
    brace: [...thinOut(curve), ...gaps].sort((a, b) => a.t - b.t),
    ref: thinOut(points),
  };
}

/** Same range on both axes of the scatter plot, rounded out to 10°. */
export function scatterDomain(points: readonly ComparedPoint[]): [number, number] {
  let lo = Infinity;
  let hi = -Infinity;
  for (const p of points) {
    lo = Math.min(lo, p.brace, p.ref);
    hi = Math.max(hi, p.brace, p.ref);
  }
  if (!Number.isFinite(lo)) return [0, 90];
  const a = Math.floor(lo / 10) * 10;
  const b = Math.ceil(hi / 10) * 10;
  return [a, b > a ? b : a + 10];
}

/** Round tick values inside a range whose ends are multiples of 10°, 8 at most. */
export function degreeTicks([lo, hi]: readonly [number, number]): number[] {
  const step = [10, 20, 30, 60].find((s) => (hi - lo) / s <= 7) ?? 90;
  const ticks: number[] = [];
  for (let v = Math.ceil(lo / step) * step; v <= hi; v += step) ticks.push(v + 0); // −0 → 0
  return ticks;
}

const r = (x: number, d: number) => Number(x.toFixed(d));

/** Results as CSV: the summary as # lines, then every compared point. */
export function comparisonCsv(
  v: ValidationResult,
  info: { session: string; reference: string },
): string {
  const metric = (x: number) => (Number.isFinite(x) ? r(x, 3) : 'n/a');
  const head = [
    `# session: ${info.session}`,
    `# reference: ${info.reference}`,
    `# offset_ms: ${r(v.offsetMs, 1)}`,
    `# n: ${v.n}`,
    `# mae_deg: ${metric(v.mae)}`,
    `# rmse_deg: ${metric(v.rmse)}`,
    `# max_error_deg: ${metric(v.maxErr)}`,
    `# bias_deg: ${metric(v.bias)}`,
    `# r2: ${metric(v.r2)}`,
  ].map((l) => l.replace(/[\r\n]+/g, ' '));
  const rows = v.points.map((p) => [
    r(p.t / 1000, 3),
    r((p.t + v.offsetMs) / 1000, 3),
    r(p.brace, 2),
    r(p.ref, 2),
    r(p.err, 2),
  ]);
  const header = ['t_reference_s', 't_brace_s', 'brace_deg', 'reference_deg', 'error_deg'];
  return `${head.join('\n')}\n${toCsv(header, rows)}`;
}

/** "+1.24 s" / "−0.30 s" */
export function offsetText(ms: number): string {
  const s = ms / 1000;
  return `${s > 0 ? '+' : s < 0 ? '−' : ''}${Math.abs(s).toFixed(2)} s`;
}
