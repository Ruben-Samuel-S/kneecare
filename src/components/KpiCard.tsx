import type { LucideIcon } from 'lucide-react';
import { ArrowDownRight, ArrowRight, ArrowUpRight } from 'lucide-react';
import { memo } from 'react';
import { formatNumber } from '@/lib/format';
import { cn } from '@/lib/utils';

export type KpiTone = 'primary' | 'accent' | 'success' | 'warning' | 'danger';

const ICON_TONE: Record<KpiTone, string> = {
  primary: 'bg-primary/10 text-primary dark:bg-accent/15 dark:text-accent',
  accent: 'bg-accent/15 text-info-ink',
  success: 'bg-success/12 text-success-ink',
  warning: 'bg-warning/15 text-warning-ink',
  danger: 'bg-danger/10 text-danger-ink',
};

export interface KpiTrend {
  direction: 'up' | 'down' | 'flat';
  /** e.g. "+4° vs last session" */
  text: string;
  /** Whether this change is good for the patient (colours the arrow); omit when neutral. */
  good?: boolean;
}

export interface KpiCardProps {
  label: string;
  /** Number (formatted with `decimals`), text, or null for "no data yet". */
  value: number | string | null;
  unit?: string;
  decimals?: number;
  icon?: LucideIcon;
  tone?: KpiTone;
  trend?: KpiTrend;
  /** Short explanation of the clinical term (shown as a tooltip). */
  hint?: string;
  className?: string;
}

const TREND_ICON = { up: ArrowUpRight, down: ArrowDownRight, flat: ArrowRight } as const;

function KpiCardBase({
  label,
  value,
  unit,
  decimals = 0,
  icon: Icon,
  tone = 'primary',
  trend,
  hint,
  className,
}: KpiCardProps) {
  const missing = value === null || (typeof value === 'number' && !Number.isFinite(value));
  const text = typeof value === 'number' ? formatNumber(value, decimals) : (value ?? '—');
  const TrendIcon = trend ? TREND_ICON[trend.direction] : null;

  return (
    <div
      className={cn(
        'flex items-start gap-4 rounded-card border bg-card p-4 text-card-foreground shadow-soft',
        className,
      )}
    >
      {Icon && (
        <span
          className={cn('grid size-11 shrink-0 place-items-center rounded-full', ICON_TONE[tone])}
        >
          <Icon className="size-5" aria-hidden="true" />
        </span>
      )}
      <div className="min-w-0 flex-1">
        <p className="truncate text-sm font-medium text-muted-foreground" title={hint}>
          {label}
        </p>
        <p className="mt-1 flex items-baseline gap-1">
          <span
            className={cn(
              'tnum text-2xl font-bold tracking-tight',
              missing && 'text-muted-foreground',
            )}
            aria-label={missing ? `${label}: no data yet` : undefined}
          >
            {text}
          </span>
          {unit && !missing && <span className="text-sm text-muted-foreground">{unit}</span>}
        </p>
        {trend && TrendIcon && (
          <p
            className={cn(
              'mt-1 inline-flex items-center gap-1 text-xs font-medium',
              trend.good === true && 'text-success-ink',
              trend.good === false && 'text-danger-ink',
              trend.good === undefined && 'text-muted-foreground',
            )}
          >
            <TrendIcon className="size-3.5" aria-hidden="true" />
            {trend.text}
          </p>
        )}
      </div>
    </div>
  );
}

/** One number with label, unit, icon and optional trend arrow (plan Section 3). */
export const KpiCard = memo(KpiCardBase);
