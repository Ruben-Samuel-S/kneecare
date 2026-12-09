import {
  Activity,
  AlertTriangle,
  Footprints,
  Gauge,
  MoveVertical,
  TrendingDown,
} from 'lucide-react';
import { KpiCard } from '@/components/KpiCard';
import { useLive } from '@/store/live';
import { useSession } from '@/store/session';

/** KPI row (plan 3.4). Re-renders once per stride, from the analysis worker. */
export function LiveKpis() {
  const k = useLive((s) => s.kpis);
  const swingMin = useSession((s) => s.targets.swingMinDeg);
  const recording = useSession((s) => s.recording !== 'idle');
  const show = <T,>(v: T) => (recording || k.strides > 0 ? v : null);
  const peak = k.lastPeakSwingDeg;

  return (
    <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3 2xl:grid-cols-6">
      <KpiCard label="Cadence" value={show(k.cadence)} unit="steps/min" icon={Footprints} />
      <KpiCard
        label="Last peak swing flexion"
        value={show(peak)}
        unit="°"
        icon={Gauge}
        tone={peak !== null && peak < swingMin ? 'danger' : 'accent'}
        hint="Highest knee bend while the foot is off the ground"
        trend={
          peak === null
            ? undefined
            : peak >= swingMin
              ? { direction: 'up', text: `≥ target ${swingMin}°`, good: true }
              : { direction: 'down', text: `below target ${swingMin}°`, good: false }
        }
      />
      <KpiCard
        label="Range of motion"
        value={show(k.romDeg)}
        unit="°"
        icon={MoveVertical}
        tone="success"
        hint="Max minus min knee angle in the last stride"
      />
      <KpiCard label="Strides" value={show(k.strides)} icon={Activity} />
      <KpiCard
        label="Stiff knee"
        value={show(k.stiffKneeCount)}
        icon={TrendingDown}
        tone="danger"
        hint="Strides with peak swing flexion below the target"
      />
      <KpiCard
        label="Hyperextension"
        value={show(k.hyperextensionCount)}
        icon={AlertTriangle}
        tone="warning"
        hint="Knee straighter than the limit during stance"
      />
    </div>
  );
}
