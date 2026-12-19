import type { KpiTrend } from '@/components/KpiCard';
import { formatNumber } from './format';

export interface TrendSpec {
  /** Unit shown after the difference, e.g. "°" or " steps/min". */
  unit?: string;
  decimals?: number;
  /** Which direction is good for the patient; omit when neither is. */
  better?: 'up' | 'down';
  /** Differences smaller than this count as no change. */
  flatBelow?: number;
  /** What the comparison is against (default "last session"). */
  against?: string;
}

/** ↑ / ↓ change of a KPI against an earlier value, or undefined when either is missing. */
export function compareTrend(
  current: number | null | undefined,
  previous: number | null | undefined,
  spec: TrendSpec = {},
): KpiTrend | undefined {
  if (current == null || previous == null) return undefined;
  if (!Number.isFinite(current) || !Number.isFinite(previous)) return undefined;
  const { unit = '', decimals = 0, better, flatBelow = 0.5, against = 'last session' } = spec;
  const diff = current - previous;
  const step = 10 ** -decimals;
  if (Math.abs(diff) < Math.max(flatBelow, step / 2)) {
    return { direction: 'flat', text: `No change vs ${against}` };
  }
  const direction = diff > 0 ? 'up' : 'down';
  const sign = diff > 0 ? '+' : '−';
  return {
    direction,
    text: `${sign}${formatNumber(Math.abs(diff), decimals)}${unit} vs ${against}`,
    ...(better ? { good: better === direction } : {}),
  };
}
