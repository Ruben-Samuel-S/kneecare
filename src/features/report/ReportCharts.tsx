import { memo } from 'react';
import {
  Area,
  CartesianGrid,
  ComposedChart,
  Line,
  ReferenceLine,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { ChartLegend, ChartTooltipCard } from '@/components/ChartParts';
import { AXIS_PROPS, CHART } from '@/components/chartTheme';
import { formatNumber } from '@/lib/format';
import type { GaitCycleRow, StrideRow } from './reportModel';

const HEIGHT = 260;

interface TooltipArgs<Row> {
  active?: boolean;
  payload?: readonly { payload?: Row }[];
}

function GaitTooltip({ active, payload }: TooltipArgs<GaitCycleRow>) {
  const row = payload?.[0]?.payload;
  if (!active || !row) return null;
  return (
    <ChartTooltipCard
      title={`${formatNumber(row.pct)}% of gait cycle`}
      rows={[
        { label: 'Mean knee angle', value: `${formatNumber(row.mean, 1)}°`, swatch: CHART.line },
        { label: '± 1 SD', value: `${formatNumber(row.sd, 1)}°` },
      ]}
    />
  );
}

export interface GaitCycleChartProps {
  rows: GaitCycleRow[];
  targetDeg: number;
  /** Mean stance % (toe-off), drawn as a vertical guide. */
  toeOffPct: number | null;
  strides: number;
}

/** Mean knee angle over 0–100% of the gait cycle with a ±1 SD band and the swing target. */
export const GaitCycleChart = memo(function GaitCycleChart({
  rows,
  targetDeg,
  toeOffPct,
  strides,
}: GaitCycleChartProps) {
  return (
    <figure className="flex flex-col gap-3">
      <div
        role="img"
        aria-label={`Gait-cycle curve: mean knee angle of ${strides} strides with ±1 SD band, target ${targetDeg}°`}
      >
        <ResponsiveContainer
          width="100%"
          height={HEIGHT}
          initialDimension={{ width: 600, height: HEIGHT }}
        >
          <ComposedChart
            accessibilityLayer={false}
            data={rows}
            margin={{ top: 8, right: 16, bottom: 4, left: -8 }}
          >
            <CartesianGrid stroke={CHART.grid} strokeDasharray="3 3" vertical={false} />
            <XAxis
              {...AXIS_PROPS}
              dataKey="pct"
              type="number"
              domain={[0, 100]}
              ticks={[0, 20, 40, 60, 80, 100]}
              tickFormatter={(v: number) => `${v}%`}
            />
            <YAxis
              {...AXIS_PROPS}
              axisLine={false}
              tickFormatter={(v: number) => `${v}°`}
              width={48}
            />
            <Tooltip content={<GaitTooltip />} cursor={{ stroke: CHART.axis, strokeWidth: 1 }} />
            <Area
              dataKey="band"
              stroke="none"
              fill={CHART.band}
              isAnimationActive={false}
              activeDot={false}
            />
            {toeOffPct !== null && (
              <ReferenceLine
                x={toeOffPct}
                stroke={CHART.axis}
                strokeDasharray="2 4"
                label={{
                  value: 'Toe-off',
                  position: 'insideTopRight',
                  fill: CHART.axis,
                  fontSize: 11,
                }}
              />
            )}
            <ReferenceLine
              y={targetDeg}
              stroke={CHART.target}
              strokeWidth={2}
              strokeDasharray="6 4"
              label={{
                value: `Target ${targetDeg}°`,
                position: 'insideTopLeft',
                fill: CHART.target,
                fontSize: 11,
              }}
            />
            <Line
              dataKey="mean"
              stroke={CHART.line}
              strokeWidth={2}
              dot={false}
              activeDot={{ r: 4, stroke: CHART.surface, strokeWidth: 2 }}
              isAnimationActive={false}
            />
          </ComposedChart>
        </ResponsiveContainer>
      </div>
      <ChartLegend
        items={[
          { label: 'Mean knee angle', mark: 'line', color: CHART.line },
          { label: '± 1 SD', mark: 'band', color: CHART.band },
          { label: `Swing target ≥ ${targetDeg}°`, mark: 'dashed', color: CHART.target },
        ]}
      />
    </figure>
  );
});

function StrideTooltip({ active, payload }: TooltipArgs<StrideRow>) {
  const row = payload?.[0]?.payload;
  if (!active || !row) return null;
  const faults = [row.stiff && 'Stiff knee', row.hyper && 'Hyperextension'].filter(Boolean);
  return (
    <ChartTooltipCard
      title={`Stride ${row.n}`}
      rows={[
        {
          label: 'Peak swing flexion',
          value: `${formatNumber(row.peak, 1)}°`,
          swatch: faults.length ? CHART.fault : CHART.line,
        },
        { label: 'Faults', value: faults.length ? faults.join(', ') : 'None' },
      ]}
    />
  );
}

interface DotProps {
  cx?: number;
  cy?: number;
  payload?: StrideRow;
}

function StrideDot({ cx, cy, payload }: DotProps) {
  if (cx === undefined || cy === undefined || !payload) return null;
  const fault = payload.stiff || payload.hyper;
  return (
    <circle
      cx={cx}
      cy={cy}
      r={fault ? 4.5 : 3}
      fill={fault ? CHART.fault : CHART.line}
      stroke={CHART.surface}
      strokeWidth={fault ? 2 : 1}
    />
  );
}

export interface StrideTrendChartProps {
  rows: StrideRow[];
  targetDeg: number;
}

/** Peak swing flexion of every valid stride; strides with a fault are drawn as red dots. */
export const StrideTrendChart = memo(function StrideTrendChart({
  rows,
  targetDeg,
}: StrideTrendChartProps) {
  const faults = rows.filter((r) => r.stiff || r.hyper).length;
  return (
    <figure className="flex flex-col gap-3">
      <div
        role="img"
        aria-label={`Peak swing flexion per stride for ${rows.length} strides, ${faults} with a fault, target ${targetDeg}°`}
      >
        <ResponsiveContainer
          width="100%"
          height={HEIGHT}
          initialDimension={{ width: 600, height: HEIGHT }}
        >
          <ComposedChart
            accessibilityLayer={false}
            data={rows}
            margin={{ top: 8, right: 16, bottom: 4, left: -8 }}
          >
            <CartesianGrid stroke={CHART.grid} strokeDasharray="3 3" vertical={false} />
            <XAxis
              {...AXIS_PROPS}
              dataKey="n"
              type="number"
              domain={['dataMin', 'dataMax']}
              allowDecimals={false}
            />
            <YAxis
              {...AXIS_PROPS}
              axisLine={false}
              domain={[(min: number) => Math.min(Math.floor(min - 5), targetDeg - 5), 'auto']}
              tickFormatter={(v: number) => `${v}°`}
              width={48}
            />
            <Tooltip content={<StrideTooltip />} cursor={{ stroke: CHART.axis, strokeWidth: 1 }} />
            <ReferenceLine
              y={targetDeg}
              stroke={CHART.target}
              strokeWidth={2}
              strokeDasharray="6 4"
            />
            <Line
              dataKey="peak"
              stroke={CHART.line}
              strokeWidth={2}
              dot={<StrideDot />}
              activeDot={{ r: 5, stroke: CHART.surface, strokeWidth: 2 }}
              isAnimationActive={false}
            />
          </ComposedChart>
        </ResponsiveContainer>
      </div>
      <ChartLegend
        items={[
          { label: 'Peak swing flexion', mark: 'line', color: CHART.line },
          { label: 'Stride with a fault', mark: 'dot', color: CHART.fault },
          { label: `Target ≥ ${targetDeg}°`, mark: 'dashed', color: CHART.target },
        ]}
      />
    </figure>
  );
});
