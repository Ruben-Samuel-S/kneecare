import { memo, useEffect, useImperativeHandle, useRef, type Ref } from 'react';
import uPlot from 'uplot';
import 'uplot/dist/uPlot.min.css';
import type { FaultEvent, GaitEvent } from '@/core/analysis';
import { cn } from '@/lib/utils';
import { useSettings } from '@/store/settings';
import {
  chartMarkers,
  interpolateY,
  peakIndex,
  phaseBands,
  type ChartMarker,
  type PhaseBand,
} from './liveChartModel';

export interface LiveChartFrame {
  /** Sample times (ms, device clock) and knee angles, oldest first; first `n` are used. */
  t: ArrayLike<number>;
  knee: ArrayLike<number>;
  n: number;
  events: readonly GaitEvent[];
  faults: readonly FaultEvent[];
  marks: readonly number[];
}

export interface LiveChartHandle {
  update: (frame: LiveChartFrame) => void;
}

export interface LiveChartProps {
  windowS?: number;
  swingMinDeg: number;
  hyperLimitDeg: number;
  /** Capacity of the reusable x/y arrays (samples). */
  maxPoints?: number;
  ref?: Ref<LiveChartHandle>;
  className?: string;
}

interface Palette {
  line: string;
  grid: string;
  axis: string;
  stance: string;
  swing: string;
  success: string;
  warning: string;
  danger: string;
  primary: string;
  accent: string;
}

function readPalette(): Palette {
  const css = getComputedStyle(document.documentElement);
  const v = (name: string, fallback: string) => css.getPropertyValue(name).trim() || fallback;
  const dark = document.documentElement.classList.contains('dark');
  return {
    line: v('--accent', '#00b0f0'),
    grid: v('--border', '#dde4ee'),
    axis: v('--muted-foreground', '#4a5568'),
    stance: dark ? 'rgba(148,163,184,0.10)' : 'rgba(21,57,122,0.06)',
    swing: dark ? 'rgba(0,176,240,0.10)' : 'rgba(0,176,240,0.08)',
    success: v('--success', '#1e8449'),
    warning: v('--warning', '#d68910'),
    danger: v('--danger', '#c0392b'),
    primary: dark ? v('--info-ink', '#7dd3fc') : v('--primary', '#15397a'),
    accent: v('--accent', '#00b0f0'),
  };
}

const Y_MIN = -15;
const Y_MAX = 100;

function LiveChartBase({
  windowS = 10,
  swingMinDeg,
  hyperLimitDeg,
  maxPoints = 1100,
  ref,
  className,
}: LiveChartProps) {
  const boxRef = useRef<HTMLDivElement>(null);
  const plotRef = useRef<uPlot | null>(null);
  const xs = useRef(new Float64Array(maxPoints));
  const ys = useRef(new Float64Array(maxPoints));
  const overlay = useRef<{ bands: PhaseBand[]; markers: ChartMarker[]; n: number }>({
    bands: [],
    markers: [],
    n: 0,
  });
  const palette = useRef<Palette | null>(null);
  const limits = useRef({ swingMinDeg, hyperLimitDeg });
  const theme = useSettings((s) => s.theme);

  useEffect(() => {
    limits.current = { swingMinDeg, hyperLimitDeg };
    plotRef.current?.redraw(false);
  }, [swingMinDeg, hyperLimitDeg]);

  useEffect(() => {
    const box = boxRef.current;
    if (!box) return;
    palette.current = readPalette();
    const pal = () => palette.current ?? readPalette();

    const opts: uPlot.Options = {
      width: Math.max(200, box.clientWidth),
      height: Math.max(160, box.clientHeight),
      legend: { show: false },
      cursor: { show: false },
      select: { show: false, left: 0, top: 0, width: 0, height: 0 },
      scales: {
        x: { time: false, range: () => [-windowS, 0] },
        y: { range: () => [Y_MIN, Y_MAX] },
      },
      axes: [
        {
          stroke: () => pal().axis,
          grid: { stroke: () => pal().grid, width: 1 },
          ticks: { show: false },
          values: (_u, splits) => splits.map((v) => (v === 0 ? 'now' : `${v}s`)),
          font: '11px Inter Variable, system-ui, sans-serif',
        },
        {
          stroke: () => pal().axis,
          grid: { stroke: () => pal().grid, width: 1 },
          ticks: { show: false },
          values: (_u, splits) => splits.map((v) => `${v}°`),
          size: 44,
          font: '11px Inter Variable, system-ui, sans-serif',
        },
      ],
      series: [
        {},
        {
          label: 'Knee angle',
          stroke: () => pal().line,
          width: 2.5,
          points: { show: false },
        },
      ],
      hooks: {
        drawClear: [
          (u) => {
            const ctx = u.ctx;
            const { top, height } = u.bbox;
            ctx.save();
            for (const b of overlay.current.bands) {
              const x0 = u.valToPos(b.from, 'x', true);
              const x1 = u.valToPos(b.to, 'x', true);
              ctx.fillStyle = b.phase === 'stance' ? pal().stance : pal().swing;
              ctx.fillRect(x0, top, x1 - x0, height);
            }
            ctx.restore();
          },
        ],
        draw: [
          (u) => {
            const ctx = u.ctx;
            const p = pal();
            const { left, top, width, height } = u.bbox;
            const dpr = uPlot.pxRatio;
            ctx.save();
            // target and limit lines
            const hline = (deg: number, color: string) => {
              const y = u.valToPos(deg, 'y', true);
              ctx.strokeStyle = color;
              ctx.lineWidth = 1.5 * dpr;
              ctx.setLineDash([6 * dpr, 4 * dpr]);
              ctx.beginPath();
              ctx.moveTo(left, y);
              ctx.lineTo(left + width, y);
              ctx.stroke();
            };
            hline(limits.current.swingMinDeg, p.success);
            hline(limits.current.hyperLimitDeg, p.warning);
            ctx.setLineDash([]);

            const n = overlay.current.n;
            for (const m of overlay.current.markers) {
              if (m.kind === 'mark') {
                const x = u.valToPos(m.x, 'x', true);
                ctx.strokeStyle = p.accent;
                ctx.lineWidth = 2 * dpr;
                ctx.beginPath();
                ctx.moveTo(x, top);
                ctx.lineTo(x, top + height);
                ctx.stroke();
                continue;
              }
              let mx = m.x;
              let deg = m.deg ?? interpolateY(xs.current, ys.current, n, m.x);
              if (m.searchFrom !== undefined) {
                const i = peakIndex(xs.current, ys.current, n, m.searchFrom, m.x);
                if (i >= 0) {
                  mx = xs.current[i]!;
                  deg = ys.current[i]!;
                }
              }
              if (!Number.isFinite(deg)) continue;
              const x = u.valToPos(mx, 'x', true);
              const y = u.valToPos(deg, 'y', true);
              const s = 5 * dpr;
              ctx.beginPath();
              if (m.kind === 'heelStrike') {
                // ▲ below the line
                ctx.fillStyle = p.primary;
                ctx.moveTo(x, y + s);
                ctx.lineTo(x - s, y + 3 * s);
                ctx.lineTo(x + s, y + 3 * s);
              } else if (m.kind === 'toeOff') {
                // ▼ above the line
                ctx.fillStyle = p.primary;
                ctx.moveTo(x, y - s);
                ctx.lineTo(x - s, y - 3 * s);
                ctx.lineTo(x + s, y - 3 * s);
              } else {
                ctx.fillStyle = m.kind === 'stiff-knee' ? p.danger : p.warning;
                ctx.arc(x, y, 1.2 * s, 0, Math.PI * 2);
              }
              ctx.closePath();
              ctx.fill();
            }
            ctx.restore();
          },
        ],
      },
    };

    const plot = new uPlot(opts, [new Float64Array(0), new Float64Array(0)], box);
    plotRef.current = plot;

    let ro: ResizeObserver | null = null;
    if (typeof ResizeObserver !== 'undefined') {
      ro = new ResizeObserver(() => {
        plot.setSize({
          width: Math.max(200, box.clientWidth),
          height: Math.max(160, box.clientHeight),
        });
      });
      ro.observe(box);
    }
    return () => {
      ro?.disconnect();
      plot.destroy();
      plotRef.current = null;
    };
  }, [windowS]);

  // New colours when the theme changes.
  useEffect(() => {
    palette.current = readPalette();
    plotRef.current?.redraw(false);
  }, [theme]);

  useImperativeHandle(ref, () => ({
    update: (f) => {
      const plot = plotRef.current;
      if (!plot) return;
      const n = Math.min(f.n, xs.current.length);
      if (n === 0) {
        overlay.current = { bands: [], markers: [], n: 0 };
        plot.setData([xs.current.subarray(0, 0), ys.current.subarray(0, 0)]);
        return;
      }
      const offset = f.n - n;
      const tLatest = f.t[f.n - 1]!;
      for (let i = 0; i < n; i++) {
        xs.current[i] = (f.t[offset + i]! - tLatest) / 1000;
        ys.current[i] = f.knee[offset + i]!;
      }
      overlay.current = {
        bands: phaseBands(f.events, tLatest, windowS),
        markers: chartMarkers(f.events, f.faults, f.marks, tLatest, windowS),
        n,
      };
      plot.setData([xs.current.subarray(0, n), ys.current.subarray(0, n)]);
    },
  }));

  return (
    <div
      ref={boxRef}
      role="img"
      aria-label={`Knee angle over the last ${windowS} seconds`}
      className={cn('h-64 w-full min-w-0', className)}
    />
  );
}

/**
 * Live knee angle, last 10 s (uPlot): stance/swing shading, heel strike ▲, toe-off ▼,
 * fault dots, target and hyperextension lines. Fed by `ref.update()` each animation frame.
 */
export const LiveChart = memo(LiveChartBase);
