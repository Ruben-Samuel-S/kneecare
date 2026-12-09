import { useState } from 'react';
import { SectionCard } from '@/components/SectionCard';
import { StatusBadge } from '@/components/StatusBadge';
import { decodeEvents, decodeFlags, type Sample } from '@/core/protocol';
import { formatNumber } from '@/lib/format';
import { useInterval } from '@/lib/useInterval';
import { liveHub } from '@/store/liveHub';

/** Refresh rate of the raw table (Hz): readable, and far from every sample. */
const REFRESH_MS = 100;

const PHASE_LABEL = ['Unknown', 'Stance', 'Swing'] as const;

function Bit({ on, label }: { on: boolean; label: string }) {
  return (
    <StatusBadge tone={on ? 'info' : 'neutral'} className="font-normal">
      {label}: {on ? 'on' : 'off'}
    </StatusBadge>
  );
}

/** Newest decoded packet, refreshed 10 times a second (plan 3.8 "raw live values"). */
export function RawValues({ active }: { active: boolean }) {
  const [latest, setLatest] = useState<Sample | undefined>(undefined);
  useInterval(() => setLatest(liveHub.buffer.latest()), REFRESH_MS, active);
  const s = active ? latest : undefined;

  if (!s) {
    return (
      <SectionCard title="Raw live values" description="The newest packet from the brace.">
        <p className="text-sm text-muted-foreground">
          {active ? 'Waiting for data…' : 'Connect the brace or start demo mode.'}
        </p>
      </SectionCard>
    );
  }

  const ev = decodeEvents(s.events);
  const fl = decodeFlags(s.flags);
  const rows: [string, string][] = [
    ['seq', String(s.seq)],
    ['t (ms)', String(s.t)],
    ['Knee', `${formatNumber(s.knee, 2)}°`],
    ['Thigh', `${formatNumber(s.thigh, 2)}°`],
    ['Shank', `${formatNumber(s.shank, 2)}°`],
    ['Shank gyro', `${formatNumber(s.gyro, 1)} °/s`],
    ['Phase', PHASE_LABEL[s.phase] ?? String(s.phase)],
    ['Battery', `${s.battery}%`],
    ['FSR heel / fore', fl.fsrFitted ? `${s.fsrHeel} / ${s.fsrFore}` : 'Not fitted'],
  ];

  return (
    <SectionCard title="Raw live values" description="The newest packet from the brace, decoded.">
      <dl className="grid gap-x-6 gap-y-3 font-mono text-sm sm:grid-cols-3 lg:grid-cols-5">
        {rows.map(([k, v]) => (
          <div key={k}>
            <dt className="font-sans text-muted-foreground">{k}</dt>
            <dd className="tnum font-semibold">{v}</dd>
          </div>
        ))}
      </dl>
      <div className="mt-4 flex flex-col gap-2 border-t pt-4">
        <div className="flex flex-wrap items-center gap-2">
          <span className="w-16 text-sm text-muted-foreground">Events</span>
          <Bit on={ev.heelStrike} label="Heel strike" />
          <Bit on={ev.toeOff} label="Toe-off" />
          <Bit on={ev.stiffKneeCue} label="Stiff-knee cue" />
          <Bit on={ev.hyperextensionCue} label="Hyperext. cue" />
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <span className="w-16 text-sm text-muted-foreground">Flags</span>
          <Bit on={fl.calibrated} label="Calibrated" />
          <Bit on={fl.fsrFitted} label="FSR fitted" />
          <Bit on={fl.thighImuError} label="Thigh IMU error" />
          <Bit on={fl.shankImuError} label="Shank IMU error" />
          <Bit on={fl.cueEnabled} label="Cue enabled" />
        </div>
      </div>
    </SectionCard>
  );
}
