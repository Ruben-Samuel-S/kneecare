import type { FaultEvent, GaitEvent } from '@/core/analysis';

export interface PhaseBand {
  phase: 'stance' | 'swing';
  /** Times in the chart's x units (s relative to the newest sample, ≤ 0). */
  from: number;
  to: number;
}

/**
 * Stance runs heel strike → toe-off, swing runs toe-off → heel strike. Built from the
 * analysis events (not packet bits), clipped to [xMin, 0]. The phase still open at the
 * right edge runs to 0.
 */
export function phaseBands(
  events: readonly GaitEvent[],
  tLatest: number,
  windowS: number,
): PhaseBand[] {
  const toX = (t: number) => (t - tLatest) / 1000;
  const xMin = -windowS;
  const bands: PhaseBand[] = [];
  let open: { phase: PhaseBand['phase']; from: number } | null = null;
  for (const e of events) {
    if (e.type === 'midSwing') continue;
    const phase: PhaseBand['phase'] = e.type === 'heelStrike' ? 'stance' : 'swing';
    const x = toX(e.t);
    if (open && open.phase !== phase) bands.push({ phase: open.phase, from: open.from, to: x });
    if (!open || open.phase !== phase) open = { phase, from: x };
  }
  if (open) bands.push({ phase: open.phase, from: open.from, to: 0 });
  return bands
    .filter((b) => b.to > xMin && b.from < 0 && b.to > b.from)
    .map((b) => ({ ...b, from: Math.max(b.from, xMin), to: Math.min(b.to, 0) }));
}

export interface ChartMarker {
  kind: 'heelStrike' | 'toeOff' | 'stiff-knee' | 'hyperextension' | 'mark';
  x: number;
  /** Faults: the reported angle (deg). */
  deg?: number;
  /** Stiff knee: start of the swing it belongs to; the dot goes on that swing's peak. */
  searchFrom?: number;
}

/** Event / fault / therapist markers inside the window, in chart x units. */
export function chartMarkers(
  events: readonly GaitEvent[],
  faults: readonly FaultEvent[],
  marks: readonly number[],
  tLatest: number,
  windowS: number,
): ChartMarker[] {
  const toX = (t: number) => (t - tLatest) / 1000;
  const inside = (x: number) => x >= -windowS && x <= 0;
  const out: ChartMarker[] = [];
  for (const e of events) {
    if (e.type === 'midSwing') continue;
    const x = toX(e.t);
    if (inside(x)) out.push({ kind: e.type, x });
  }
  for (const f of faults) {
    const x = toX(f.t);
    if (!inside(x)) continue;
    const m: ChartMarker = { kind: f.type, x, deg: f.valueDeg };
    if (f.type === 'stiff-knee') {
      for (let i = events.length - 1; i >= 0; i--) {
        const e = events[i]!;
        if (e.type === 'toeOff' && e.t < f.t) {
          m.searchFrom = Math.max(toX(e.t), -windowS);
          break;
        }
      }
    }
    out.push(m);
  }
  for (const m of marks) {
    const x = toX(m);
    if (inside(x)) out.push({ kind: 'mark', x });
  }
  return out;
}

/** Linear interpolation of y at x over the first n points (xs ascending). NaN if empty. */
export function interpolateY(
  xs: ArrayLike<number>,
  ys: ArrayLike<number>,
  n: number,
  x: number,
): number {
  if (n <= 0) return NaN;
  if (x <= xs[0]!) return ys[0]!;
  if (x >= xs[n - 1]!) return ys[n - 1]!;
  let lo = 0;
  let hi = n - 1;
  while (hi - lo > 1) {
    const mid = (lo + hi) >>> 1;
    if (xs[mid]! <= x) lo = mid;
    else hi = mid;
  }
  const x0 = xs[lo]!;
  const x1 = xs[hi]!;
  const f = x1 === x0 ? 0 : (x - x0) / (x1 - x0);
  return ys[lo]! + f * (ys[hi]! - ys[lo]!);
}

/** Index of the largest y with x in [from, to] over the first n points, or -1. */
export function peakIndex(
  xs: ArrayLike<number>,
  ys: ArrayLike<number>,
  n: number,
  from: number,
  to: number,
): number {
  let best = -1;
  for (let i = 0; i < n; i++) {
    const x = xs[i]!;
    if (x < from) continue;
    if (x > to) break;
    if (best < 0 || ys[i]! > ys[best]!) best = i;
  }
  return best;
}
