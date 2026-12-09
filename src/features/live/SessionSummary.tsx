import { CheckCircle2, X } from 'lucide-react';
import { BuildNote } from '@/components/BuildNote';
import { SectionCard } from '@/components/SectionCard';
import { StatusBadge } from '@/components/StatusBadge';
import { Button } from '@/components/ui/button';
import { formatElapsed, formatNumber } from '@/lib/format';
import { useLive } from '@/store/live';

/** Shown after Stop: what was recorded (kept in memory until saving arrives in Prompt 6). */
export function SessionSummary() {
  const result = useLive((s) => s.lastResult);
  const clear = useLive((s) => s.setResult);
  if (!result) return null;

  const { summary } = result.analysis;
  const rows: [string, string][] = [
    ['Recorded', formatElapsed(result.recording.spanMs)],
    ['Strides', formatNumber(summary.strideCount)],
    [
      'Cadence',
      summary.meanCadence === null ? '—' : `${formatNumber(summary.meanCadence)} steps/min`,
    ],
    [
      'Mean peak swing flexion',
      summary.meanPeakSwingDeg === null ? '—' : `${formatNumber(summary.meanPeakSwingDeg, 1)}°`,
    ],
    ['Stance', summary.meanStancePct === null ? '—' : `${formatNumber(summary.meanStancePct)}%`],
    ['Fault rate', summary.faultRatePct === null ? '—' : `${formatNumber(summary.faultRatePct)}%`],
    ['Stiff knee', formatNumber(summary.stiffKneeCount)],
    ['Hyperextension', formatNumber(summary.hyperextensionCount)],
    [
      'Raw data',
      `${formatNumber(result.recording.sampleCount)} samples · ${result.recording.chunks.length} × 10 s chunks`,
    ],
    ['Marked events', formatNumber(result.recording.markers.length)],
  ];

  return (
    <SectionCard
      title="Session recorded"
      description="Summary of the session you just stopped."
      actions={
        <>
          <StatusBadge tone="success" icon={CheckCircle2}>
            Complete
          </StatusBadge>
          <Button
            variant="ghost"
            size="icon-sm"
            onClick={() => clear(null)}
            aria-label="Close summary"
          >
            <X aria-hidden="true" />
          </Button>
        </>
      }
    >
      <dl className="grid gap-x-6 gap-y-3 text-sm sm:grid-cols-2 lg:grid-cols-5">
        {rows.map(([k, v]) => (
          <div key={k}>
            <dt className="text-muted-foreground">{k}</dt>
            <dd className="tnum font-semibold">{v}</dd>
          </div>
        ))}
      </dl>
      <BuildNote className="mt-4">
        Saving to this device and the full report arrive in Prompt 6
      </BuildNote>
    </SectionCard>
  );
}
