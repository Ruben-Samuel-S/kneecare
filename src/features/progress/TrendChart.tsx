import { memo } from 'react';
import {
  CartesianGrid,
  Line,
  LineChart,
  ReferenceLine,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { ChartTooltipCard } from '@/components/ChartParts';
import { AXIS_PROPS, CHART } from '@/components/chartTheme';
import { formatNumber } from '@/lib/format';

export interface TrendPoint {
  /** Session number for this patient (1-based). */
  n: number;
  /** Short date for the axis, e.g. "9 Dec". */
  label: string;
  /** Full date for the tooltip. */
  date: string;
  value: number | null;
}

export interface TrendChartProps {
  title: string;
  points: TrendPoint[];
  unit: string;
  decimals?: number;
  /** Optional goal line, e.g. the swing target. */
  target?: { value: number; label: string };
}

interface TooltipArgs {
  active?: boolean;
  payload?: readonly { payload?: TrendPoint }[];
}

/** One metric across sessions (plan 3.6): a single 2 px line, dots on each session. */
export const TrendChart = memo(function TrendChart({
  title,
  points,
  unit,
  decimals = 0,
  target,
}: TrendChartProps) {
  const fmt = (v: number | null) => (v === null ? '—' : `${formatNumber(v, decimals)}${unit}`);
  const first = points.find((p) => p.value !== null);
  const last = points.findLast((p) => p.value !== null);

  const TooltipBody = ({ active, payload }: TooltipArgs) => {
    const p = payload?.[0]?.payload;
    if (!active || !p) return null;
    return (
      <ChartTooltipCard
        title={`Session ${p.n} · ${p.date}`}
        rows={[{ label: title, value: fmt(p.value), swatch: CHART.line }]}
      />
    );
  };

  return (
    <figure
      role="img"
      aria-label={`${title} over ${points.length} sessions: from ${fmt(first?.value ?? null)} to ${fmt(last?.value ?? null)}`}
    >
      <ResponsiveContainer width="100%" height={200} initialDimension={{ width: 400, height: 200 }}>
        <LineChart
          accessibilityLayer={false}
          data={points}
          margin={{ top: 12, right: 16, bottom: 0, left: -8 }}
        >
          <CartesianGrid stroke={CHART.grid} strokeDasharray="3 3" vertical={false} />
          <XAxis {...AXIS_PROPS} dataKey="label" interval="preserveStartEnd" minTickGap={16} />
          <YAxis
            {...AXIS_PROPS}
            axisLine={false}
            width={52}
            domain={['auto', 'auto']}
            tickFormatter={(v: number) =>
              `${formatNumber(v)}${unit.trim().length <= 1 ? unit : ''}`
            }
          />
          <Tooltip content={<TooltipBody />} cursor={{ stroke: CHART.axis, strokeWidth: 1 }} />
          {target && (
            <ReferenceLine
              y={target.value}
              stroke={CHART.target}
              strokeWidth={2}
              strokeDasharray="6 4"
              label={{
                value: target.label,
                position: 'insideTopLeft',
                fill: CHART.target,
                fontSize: 11,
              }}
            />
          )}
          <Line
            dataKey="value"
            stroke={CHART.line}
            strokeWidth={2}
            connectNulls
            dot={{ r: 4, fill: CHART.line, stroke: CHART.surface, strokeWidth: 2 }}
            activeDot={{ r: 5, stroke: CHART.surface, strokeWidth: 2 }}
            isAnimationActive={false}
          />
        </LineChart>
      </ResponsiveContainer>
    </figure>
  );
});
