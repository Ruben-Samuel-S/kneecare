/**
 * Shared look for the Recharts report and progress charts: recessive grid and axes in the
 * text-muted ink, one 2 px series line, tooltips in a card. Colours are CSS variables
 * (--chart-*), so light, dark and print follow the theme.
 */
export const CHART = {
  line: 'var(--chart-line)',
  band: 'var(--chart-band)',
  ref: 'var(--chart-ref)',
  target: 'var(--chart-target)',
  fault: 'var(--chart-fault)',
  grid: 'var(--chart-grid)',
  axis: 'var(--chart-axis)',
  surface: 'var(--card)',
} as const;

export const AXIS_PROPS = {
  stroke: CHART.grid,
  tick: { fill: CHART.axis, fontSize: 12 },
  tickLine: false,
} as const;
