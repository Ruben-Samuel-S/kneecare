import { render, screen } from '@testing-library/react';
import { createRef } from 'react';
import { KneeDial, type KneeDialHandle } from './KneeDial';
import { LegFigure, type LegFigureHandle } from './LegFigure';
import { LiveChart, type LiveChartHandle } from './LiveChart';

interface FakePlot {
  data: ArrayLike<number>[];
  redraws: number;
  destroyed: boolean;
}

// jsdom has no canvas: replace uPlot with a recorder of what the chart hands it.
const { plots, FakePlotClass } = vi.hoisted(() => {
  const plots: FakePlot[] = [];
  class FakePlotClass {
    static pxRatio = 1;
    data: ArrayLike<number>[];
    redraws = 0;
    destroyed = false;
    bbox = { left: 0, top: 0, width: 100, height: 100 };
    ctx = new Proxy({}, { get: () => () => undefined, set: () => true });
    readonly opts: { hooks: Record<string, ((u: unknown) => void)[]> };
    constructor(
      opts: { hooks: Record<string, ((u: unknown) => void)[]> },
      data: ArrayLike<number>[],
    ) {
      this.opts = opts;
      this.data = data;
      plots.push(this);
    }
    setData(d: ArrayLike<number>[]) {
      this.data = d;
      this.runHooks();
    }
    redraw() {
      this.redraws++;
    }
    setSize() {}
    destroy() {
      this.destroyed = true;
    }
    valToPos(v: number) {
      return v;
    }
    runHooks() {
      for (const h of [...this.opts.hooks.drawClear!, ...this.opts.hooks.draw!]) h(this);
    }
  }
  return { plots, FakePlotClass };
});
vi.mock('uplot', () => ({ default: FakePlotClass }));

describe('KneeDial', () => {
  it('shows the value as a meter with target and hyperextension zones', () => {
    render(<KneeDial value={52} swingMinDeg={40} hyperLimitDeg={0} />);
    const dial = screen.getByRole('meter', { name: 'Knee angle' });
    expect(dial).toHaveAttribute('aria-valuenow', '52');
    expect(dial).toHaveAttribute('aria-valuemin', '-10');
    expect(dial).toHaveAttribute('aria-valuemax', '100');
    expect(dial).toHaveAttribute('aria-valuetext', '52° In swing target');
    expect(dial).toHaveAttribute('data-zone', 'target');
    expect(screen.getByTestId('target-zone')).toBeInTheDocument();
    expect(screen.getByTestId('hyper-zone')).toBeInTheDocument();
    expect(screen.getByText('52°')).toHaveClass('tnum');
  });

  it('shows an em dash with no data and hides the zone when the limit is the dial minimum', () => {
    render(<KneeDial swingMinDeg={40} hyperLimitDeg={-10} />);
    const dial = screen.getByRole('meter');
    expect(dial).not.toHaveAttribute('aria-valuenow');
    expect(dial).toHaveAttribute('aria-valuetext', 'No data');
    expect(screen.getByText('—')).toBeInTheDocument();
    expect(screen.queryByTestId('hyper-zone')).toBeNull();
  });

  it('updates through the ref without re-rendering', () => {
    const ref = createRef<KneeDialHandle>();
    render(<KneeDial ref={ref} swingMinDeg={40} hyperLimitDeg={0} />);
    ref.current!.update(-4.4);
    const dial = screen.getByRole('meter');
    expect(dial).toHaveAttribute('data-zone', 'hyper');
    expect(dial).toHaveAttribute('aria-valuenow', '-4');
    expect(screen.getByText('-4°')).toBeInTheDocument();
    expect(screen.getByText('Below hyperextension limit')).toBeInTheDocument();
    ref.current!.update(20);
    expect(dial).toHaveAttribute('data-zone', 'normal');
    expect(dial).toHaveAttribute('aria-valuetext', '20°');
    ref.current!.update(null);
    expect(dial).not.toHaveAttribute('aria-valuenow');
    expect(screen.getByText('—')).toBeInTheDocument();
  });
});

describe('LegFigure', () => {
  it('labels the affected side and bends with the angles', () => {
    const ref = createRef<LegFigureHandle>();
    const { container } = render(<LegFigure ref={ref} side="L" thighDeg={10} kneeDeg={30} />);
    expect(screen.getByText(/left/i)).toBeInTheDocument();
    const groups = container.querySelectorAll('svg g[transform]');
    expect(groups).toHaveLength(2);
    expect(groups[0]).toHaveAttribute('transform', expect.stringContaining('rotate(-10'));
    expect(groups[1]).toHaveAttribute('transform', expect.stringContaining('rotate(30'));
    ref.current!.update(null, 65);
    expect(groups[0]).toHaveAttribute('transform', expect.stringContaining('rotate(0'));
    expect(groups[1]).toHaveAttribute('transform', expect.stringContaining('rotate(65'));
  });

  it('has no caption without a side', () => {
    const { container } = render(<LegFigure />);
    expect(container.querySelector('figcaption')).toBeNull();
  });
});

describe('LiveChart', () => {
  beforeEach(() => {
    plots.length = 0;
  });

  it('plots the last 10 s relative to the newest sample and draws overlays', () => {
    const ref = createRef<LiveChartHandle>();
    const { unmount } = render(
      <LiveChart ref={ref} swingMinDeg={40} hyperLimitDeg={0} maxPoints={4} />,
    );
    expect(
      screen.getByRole('img', { name: 'Knee angle over the last 10 seconds' }),
    ).toBeInTheDocument();
    const plot = plots[0]!;

    const t = [1000, 2000, 3000, 4000, 5000];
    const knee = [0, 10, 60, 20, 5];
    ref.current!.update({
      t,
      knee,
      n: 5,
      events: [
        { type: 'toeOff', t: 2000, index: 0, gyro: 0 },
        { type: 'heelStrike', t: 4000, index: 0, gyro: 0 },
      ],
      faults: [{ type: 'stiff-knee', t: 4000, valueDeg: 30, limitDeg: 40, strideIdx: null }],
      marks: [4500],
    });
    // keeps the newest maxPoints samples, x in seconds before "now"
    expect(Array.from(plot.data[0]!)).toEqual([-3, -2, -1, 0]);
    expect(Array.from(plot.data[1]!)).toEqual([10, 60, 20, 5]);

    ref.current!.update({ t, knee, n: 0, events: [], faults: [], marks: [] });
    expect(plot.data[0]!.length).toBe(0);

    unmount();
    expect(plot.destroyed).toBe(true);
  });

  it('redraws when the targets change', () => {
    const { rerender } = render(<LiveChart swingMinDeg={40} hyperLimitDeg={0} />);
    const before = plots[0]!.redraws;
    rerender(<LiveChart swingMinDeg={50} hyperLimitDeg={0} />);
    expect(plots[0]!.redraws).toBeGreaterThan(before);
  });
});
