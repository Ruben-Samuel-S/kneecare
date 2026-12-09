import { useRef } from 'react';
import { KneeDial, type KneeDialHandle } from '@/components/KneeDial';
import { LegFigure, type LegFigureHandle } from '@/components/LegFigure';
import { LiveChart, type LiveChartHandle } from '@/components/LiveChart';
import { SectionCard } from '@/components/SectionCard';
import { useAnimationFrame } from '@/lib/useAnimationFrame';
import { LIVE_BUFFER_CAPACITY, liveHub } from '@/store/liveHub';
import { useSession } from '@/store/session';

const WINDOW_S = 10;
/** A phase older than this is stale (patient stopped walking). */
const PHASE_STALE_MS = 2500;

/**
 * Dial, leg drawing and chart. One requestAnimationFrame loop reads the hub's ring buffer
 * and updates them directly: no React render per sample or per frame.
 */
export function LiveView({ streaming }: { streaming: boolean }) {
  const targets = useSession((s) => s.targets);
  const side = useSession((s) => s.patient?.side ?? null);
  const dial = useRef<KneeDialHandle>(null);
  const leg = useRef<LegFigureHandle>(null);
  const chart = useRef<LiveChartHandle>(null);
  const phaseRef = useRef<HTMLSpanElement>(null);
  const tBuf = useRef(new Float64Array(LIVE_BUFFER_CAPACITY));
  const kBuf = useRef(new Float64Array(LIVE_BUFFER_CAPACITY));

  useAnimationFrame(() => {
    const b = liveHub.buffer;
    if (b.size === 0) {
      dial.current?.update(null);
      leg.current?.update(0, 0);
      chart.current?.update({
        t: tBuf.current,
        knee: kBuf.current,
        n: 0,
        events: [],
        faults: [],
        marks: [],
      });
      return;
    }
    const knee = b.value('knee', -1);
    const tLatest = b.value('t', -1);
    dial.current?.update(knee);
    leg.current?.update(b.value('thigh', -1), knee);

    const n = b.countSince(tLatest - WINDOW_S * 1000);
    b.copyChannel('t', tBuf.current, n);
    b.copyChannel('knee', kBuf.current, n);
    chart.current?.update({
      t: tBuf.current,
      knee: kBuf.current,
      n,
      events: liveHub.events,
      faults: liveHub.faults,
      marks: liveHub.markers,
    });

    if (phaseRef.current) {
      let phase = '—';
      for (let i = liveHub.events.length - 1; i >= 0; i--) {
        const e = liveHub.events[i]!;
        if (e.type === 'midSwing') continue;
        if (tLatest - e.t < PHASE_STALE_MS) phase = e.type === 'heelStrike' ? 'Stance' : 'Swing';
        break;
      }
      if (phaseRef.current.textContent !== phase) phaseRef.current.textContent = phase;
    }
  }, streaming);

  return (
    <div className="grid gap-6 lg:grid-cols-12">
      <SectionCard title="Knee angle" className="lg:col-span-5">
        <div className="flex items-center gap-4">
          <div className="min-w-0 flex-1">
            <KneeDial
              ref={dial}
              swingMinDeg={targets.swingMinDeg}
              hyperLimitDeg={targets.hyperLimitDeg}
            />
          </div>
          <LegFigure ref={leg} side={side} className="h-52 shrink-0" />
        </div>
        <dl className="mt-4 grid grid-cols-3 gap-2 border-t pt-4 text-sm">
          <div>
            <dt className="text-muted-foreground">Gait phase</dt>
            <dd className="font-semibold">
              <span ref={phaseRef}>—</span>
            </dd>
          </div>
          <div>
            <dt className="text-muted-foreground">Swing target</dt>
            <dd className="tnum font-semibold">≥ {targets.swingMinDeg}°</dd>
          </div>
          <div>
            <dt className="text-muted-foreground">Hyperext. limit</dt>
            <dd className="tnum font-semibold">{targets.hyperLimitDeg}°</dd>
          </div>
        </dl>
      </SectionCard>

      <SectionCard
        title="Knee angle · last 10 s"
        description="Stance ■ grey, swing ■ blue · heel strike ▲ · toe-off ▼ · fault ●"
        className="lg:col-span-7"
      >
        <LiveChart
          ref={chart}
          windowS={WINDOW_S}
          swingMinDeg={targets.swingMinDeg}
          hyperLimitDeg={targets.hyperLimitDeg}
          className="h-72"
        />
      </SectionCard>
    </div>
  );
}
