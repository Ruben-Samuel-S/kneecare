import { memo, useMemo } from 'react';
import {
  CartesianGrid,
  ComposedChart,
  Line,
  LineChart,
  ReferenceLine,
  ResponsiveContainer,
  Scatter,
  ScatterChart,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { ChartLegend, ChartTooltipCard } from '@/components/ChartParts';
import { AXIS_PROPS, CHART } from '@/components/chartTheme';
import type { ComparedPoint, Series } from '@/core/analysis';
import { formatNumber } from '@/lib/format';
import {
  SPARSE_POINTS,
  degreeTicks,
  overlayRows,
  scatterDomain,
  thinOut,
  type OverlayRow,
} from './validateModel';

const HEIGHT = 280;
const MARGIN = { top: 8, right: 16, bottom: 4, left: -8 };
const deg = (v: number) => `${formatNumber(v, 1)}°`;
const degTick = (v: number) => `${formatNumber(v)}°`;
const secTick = (v: number) => `${formatNumber(v, Number.isInteger(v) ? 0 : 1)} s`;

interface TooltipArgs<Row> {
  active?: boolean;
  payload?: readonly { payload?: Row }[];
}

function OverlayTooltip({ active, payload }: TooltipArgs<OverlayRow>) {
  const rows = (payload ?? []).flatMap((p) => (p.payload ? [p.payload] : []));
  if (!active || !rows.length) return null;
  const brace = rows.find((r) => r.brace != null)?.brace;
  const ref = rows.find((r) => r.reference !== undefined)?.reference;
  return (
    <ChartTooltipCard
      title={`${formatNumber(rows[0]!.t, 2)} s`}
      rows={[
        ...(brace != null ? [{ label: 'Brace', value: deg(brace), swatch: CHART.line }] : []),
        ...(ref !== undefined ? [{ label: 'Reference', value: deg(ref), swatch: CHART.ref }] : []),
      ]}
    />
  );
}

/** Brace and reference on one time axis: the check that the alignment is right. */
export const OverlayChart = memo(function OverlayChart({
  brace,
  reference,
  offsetMs,
}: {
  brace: Series;
  reference: Series;
  offsetMs: number;
}) {
  const rows = useMemo(() => overlayRows(brace, reference, offsetMs), [brace, reference, offsetMs]);
  const sparse = reference.t.length <= SPARSE_POINTS;
  return (
    <figure className="flex flex-col gap-3">
      <div role="img" aria-label="Brace and reference knee angle over time at the current offset">
        <ResponsiveContainer
          width="100%"
          height={HEIGHT}
          initialDimension={{ width: 800, height: HEIGHT }}
        >
          <LineChart accessibilityLayer={false} margin={MARGIN}>
            <CartesianGrid stroke={CHART.grid} strokeDasharray="3 3" vertical={false} />
            <XAxis
              {...AXIS_PROPS}
              dataKey="t"
              type="number"
              domain={['dataMin', 'dataMax']}
              allowDuplicatedCategory={false}
              tickFormatter={secTick}
              tickCount={8}
            />
            <YAxis {...AXIS_PROPS} axisLine={false} tickFormatter={degTick} width={48} />
            <Tooltip content={<OverlayTooltip />} cursor={{ stroke: CHART.axis, strokeWidth: 1 }} />
            <Line
              data={rows.brace}
              dataKey="brace"
              stroke={CHART.line}
              strokeWidth={2}
              dot={false}
              activeDot={false}
              isAnimationActive={false}
            />
            <Line
              data={rows.ref}
              dataKey="reference"
              stroke={CHART.ref}
              strokeWidth={sparse ? 0 : 2}
              dot={
                sparse ? { r: 5, fill: CHART.ref, stroke: CHART.surface, strokeWidth: 2 } : false
              }
              activeDot={false}
              isAnimationActive={false}
            />
          </LineChart>
        </ResponsiveContainer>
      </div>
      <ChartLegend
        items={[
          { label: 'Brace', mark: 'line', color: CHART.line },
          { label: 'Reference', mark: sparse ? 'dot' : 'line', color: CHART.ref },
        ]}
      />
    </figure>
  );
});

/** `reference`, not `ref`: see OverlayRow. */
interface DrawnPoint {
  s: number;
  brace: number;
  reference: number;
  err: number;
}

function PointTooltip({ active, payload }: TooltipArgs<DrawnPoint>) {
  const p = payload?.[0]?.payload;
  if (!active || !p) return null;
  return (
    <ChartTooltipCard
      title={`${formatNumber(p.s, 2)} s`}
      rows={[
        { label: 'Brace', value: deg(p.brace) },
        { label: 'Reference', value: deg(p.reference) },
        { label: 'Error', value: deg(p.err) },
      ]}
    />
  );
}

const drawnPoints = (points: readonly ComparedPoint[], offsetMs: number): DrawnPoint[] =>
  thinOut(points).map((p) => ({
    s: (p.t + offsetMs) / 1000,
    brace: p.brace,
    reference: p.ref,
    err: p.err,
  }));

export interface PointsChartProps {
  points: readonly ComparedPoint[];
  offsetMs: number;
}

/** Brace against reference, with the y = x line of perfect agreement. */
export const AgreementScatter = memo(function AgreementScatter({
  points,
  offsetMs,
}: PointsChartProps) {
  const domain = scatterDomain(points);
  const [lo, hi] = domain;
  const ticks = degreeTicks(domain);
  const axisLabel = { fill: CHART.axis, fontSize: 12 };
  return (
    <figure className="flex flex-col gap-3">
      <div
        role="img"
        aria-label={`Scatter plot of brace against reference, ${points.length} points`}
      >
        <ResponsiveContainer
          width="100%"
          height={HEIGHT}
          initialDimension={{ width: 400, height: HEIGHT }}
        >
          <ScatterChart accessibilityLayer={false} margin={{ ...MARGIN, bottom: 18 }}>
            <CartesianGrid stroke={CHART.grid} strokeDasharray="3 3" />
            <XAxis
              {...AXIS_PROPS}
              dataKey="reference"
              type="number"
              domain={domain}
              ticks={ticks}
              tickFormatter={degTick}
              label={{ value: 'Reference', position: 'insideBottom', offset: -12, ...axisLabel }}
            />
            <YAxis
              {...AXIS_PROPS}
              dataKey="brace"
              type="number"
              domain={domain}
              ticks={ticks}
              tickFormatter={degTick}
              width={64}
              label={{
                value: 'Brace',
                angle: -90,
                position: 'insideLeft',
                offset: 14,
                ...axisLabel,
              }}
            />
            <Tooltip content={<PointTooltip />} cursor={false} />
            <ReferenceLine
              segment={[
                { x: lo, y: lo },
                { x: hi, y: hi },
              ]}
              stroke={CHART.target}
              strokeWidth={2}
              strokeDasharray="6 4"
            />
            <Scatter
              data={drawnPoints(points, offsetMs)}
              fill={CHART.line}
              fillOpacity={points.length > SPARSE_POINTS ? 0.45 : 1}
              isAnimationActive={false}
            />
          </ScatterChart>
        </ResponsiveContainer>
      </div>
      <ChartLegend
        items={[
          { label: 'Compared point', mark: 'dot', color: CHART.line },
          { label: 'Perfect agreement (y = x)', mark: 'dashed', color: CHART.target },
        ]}
      />
    </figure>
  );
});

/** Signed error (brace − reference) over time. */
export const ErrorChart = memo(function ErrorChart({ points, offsetMs }: PointsChartProps) {
  const sparse = points.length <= SPARSE_POINTS;
  return (
    <figure className="flex flex-col gap-3">
      <div role="img" aria-label={`Error over time, ${points.length} points`}>
        <ResponsiveContainer
          width="100%"
          height={HEIGHT}
          initialDimension={{ width: 400, height: HEIGHT }}
        >
          <ComposedChart
            accessibilityLayer={false}
            data={drawnPoints(points, offsetMs)}
            margin={MARGIN}
          >
            <CartesianGrid stroke={CHART.grid} strokeDasharray="3 3" vertical={false} />
            <XAxis
              {...AXIS_PROPS}
              dataKey="s"
              type="number"
              domain={['dataMin', 'dataMax']}
              tickFormatter={secTick}
            />
            <YAxis {...AXIS_PROPS} axisLine={false} tickFormatter={degTick} width={48} />
            <Tooltip content={<PointTooltip />} cursor={{ stroke: CHART.axis, strokeWidth: 1 }} />
            <ReferenceLine y={0} stroke={CHART.axis} strokeWidth={1} />
            <Line
              dataKey="err"
              stroke={CHART.line}
              strokeWidth={sparse ? 2 : 1.5}
              dot={
                sparse ? { r: 4, fill: CHART.line, stroke: CHART.surface, strokeWidth: 2 } : false
              }
              activeDot={{ r: 4, stroke: CHART.surface, strokeWidth: 2 }}
              isAnimationActive={false}
            />
          </ComposedChart>
        </ResponsiveContainer>
      </div>
      <p className="text-xs text-muted-foreground">
        Above 0° the brace reads higher than the reference, below 0° lower.
      </p>
    </figure>
  );
});
