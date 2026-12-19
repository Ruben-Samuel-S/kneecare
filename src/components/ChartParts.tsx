import type { ReactNode } from 'react';
import { cn } from '@/lib/utils';

export function ChartTooltipCard({
  title,
  rows,
}: {
  title: ReactNode;
  rows: { label: string; value: string; swatch?: string }[];
}) {
  return (
    <div className="rounded-input border bg-card px-3 py-2 text-xs shadow-soft">
      <p className="mb-1 font-semibold text-foreground">{title}</p>
      <dl className="grid gap-0.5">
        {rows.map((r) => (
          <div key={r.label} className="flex items-center gap-2">
            {r.swatch && (
              <span
                className="inline-block size-2 rounded-full"
                style={{ background: r.swatch }}
                aria-hidden="true"
              />
            )}
            <dt className="text-muted-foreground">{r.label}</dt>
            <dd className="ml-auto pl-3 tnum font-semibold text-foreground">{r.value}</dd>
          </div>
        ))}
      </dl>
    </div>
  );
}

export type LegendMark = 'line' | 'dashed' | 'dot' | 'band';

/** Legend under a chart: the mark drawn as it appears in the plot, plus a text label. */
export function ChartLegend({
  items,
  className,
}: {
  items: { label: string; mark: LegendMark; color: string }[];
  className?: string;
}) {
  return (
    <ul className={cn('flex flex-wrap gap-x-5 gap-y-1 text-xs text-muted-foreground', className)}>
      {items.map((it) => (
        <li key={it.label} className="flex items-center gap-1.5">
          <svg width="18" height="10" aria-hidden="true">
            {it.mark === 'line' && (
              <line x1="1" y1="5" x2="17" y2="5" stroke={it.color} strokeWidth="2" />
            )}
            {it.mark === 'dashed' && (
              <line
                x1="1"
                y1="5"
                x2="17"
                y2="5"
                stroke={it.color}
                strokeWidth="2"
                strokeDasharray="4 3"
              />
            )}
            {it.mark === 'dot' && <circle cx="9" cy="5" r="4" fill={it.color} />}
            {it.mark === 'band' && (
              <rect x="1" y="1" width="16" height="8" rx="2" fill={it.color} />
            )}
          </svg>
          {it.label}
        </li>
      ))}
    </ul>
  );
}
