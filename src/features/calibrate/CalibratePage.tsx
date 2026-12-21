import type { LucideIcon } from 'lucide-react';
import {
  ArrowRight,
  Bluetooth,
  Check,
  CheckCircle2,
  Cpu,
  PersonStanding,
  PlayCircle,
  RotateCcw,
  RotateCw,
} from 'lucide-react';
import { useEffect, useState } from 'react';
import { Link } from 'react-router';
import { ConnectionBadge } from '@/components/ConnectionBadge';
import { EmptyState } from '@/components/EmptyState';
import { Loading } from '@/components/LoadState';
import { PageHeader } from '@/components/PageHeader';
import { SectionCard } from '@/components/SectionCard';
import { Button } from '@/components/ui/button';
import type { Activity } from '@/core/sources';
import { isWebBluetoothSupported } from '@/lib/browser';
import { formatDateTime, formatNumber } from '@/lib/format';
import { cn } from '@/lib/utils';
import { useConnection } from '@/store/connection';
import { liveHub } from '@/store/liveHub';
import { useSession } from '@/store/session';
import { BendStep, SensorStep, StillStep } from './steps';

interface Step {
  title: string;
  description: string;
  icon: LucideIcon;
  /** What the demo brace does during this step (ignored for a real brace). */
  demo: Activity;
}

const STEPS: readonly Step[] = [
  {
    title: 'Sensor check',
    description: 'Thigh and shank angles both respond. A tick for each IMU.',
    icon: Cpu,
    demo: 'walking',
  },
  {
    title: 'Stand still · 3 s',
    description: 'Sets the standing zero (knee angle = 0°).',
    icon: PersonStanding,
    demo: 'standing',
  },
  {
    title: 'Bend check',
    description: 'Bend slowly; the angle rises smoothly past 60°.',
    icon: RotateCw,
    demo: 'bending',
  },
];

function Stepper({ current }: { current: number }) {
  return (
    <ol className="grid gap-4 md:grid-cols-3" aria-label="Calibration steps">
      {STEPS.map((step, i) => {
        const Icon = step.icon;
        const done = i < current;
        const active = i === current;
        return (
          <li
            key={step.title}
            aria-current={active ? 'step' : undefined}
            className={cn(
              'flex items-start gap-3 rounded-card border bg-card p-4 shadow-soft',
              active && 'border-accent ring-2 ring-accent/30',
            )}
          >
            <span
              className={cn(
                'grid size-9 shrink-0 place-items-center rounded-full text-sm font-bold',
                done && 'bg-success text-white',
                active && 'bg-accent text-accent-foreground',
                !done && !active && 'bg-muted text-muted-foreground',
              )}
            >
              {done ? <Check className="size-4" aria-label="Done" /> : i + 1}
            </span>
            <div className="min-w-0">
              <h2 className="flex items-center gap-2 font-semibold">
                <Icon className="size-4 text-muted-foreground" aria-hidden="true" /> {step.title}
              </h2>
              <p className="text-sm text-muted-foreground">{step.description}</p>
            </div>
          </li>
        );
      })}
    </ol>
  );
}

/** Calibration wizard (plan 3.3): sensor check → stand still 3 s → bend check. */
export function CalibratePage() {
  const status = useConnection((s) => s.status);
  const source = useConnection((s) => s.source);
  const deviceName = useConnection((s) => s.deviceName);
  const calibration = useSession((s) => s.calibration);
  const setCalibration = useSession((s) => s.setCalibration);
  const [step, setStep] = useState(0);
  const [zeroDeg, setZeroDeg] = useState(0);
  const [run, setRun] = useState(0); // remounts the steps on "Calibrate again"
  const [error, setError] = useState<string | null>(null);
  const ready = status === 'connected';
  const bluetooth = isWebBluetoothSupported();

  // Demo brace: walk for the sensor check, stand for the zero, bend for the bend check.
  useEffect(() => {
    if (!ready) return;
    liveHub.setDemoActivity(STEPS[step]?.demo ?? 'walking');
  }, [step, ready, source]);
  useEffect(() => () => liveHub.setDemoActivity('walking'), []);

  const again = () => {
    setStep(0);
    setRun((r) => r + 1);
  };

  const finish = (bendPeakDeg: number) => {
    setCalibration({
      at: Date.now(),
      source: source ?? 'demo',
      deviceName,
      zeroDeg,
      bendPeakDeg,
    });
    setStep(3);
  };

  const connect = () => {
    setError(null);
    liveHub
      .connectBrace()
      .catch((e: unknown) => setError(e instanceof Error ? e.message : String(e)));
  };

  return (
    <>
      <PageHeader
        title="Calibration"
        description="Three quick steps before each session so the knee angle reads 0° when standing straight."
        eyebrow={<ConnectionBadge info={{ status, source }} />}
      />

      <Stepper current={ready ? step : -1} />

      {status === 'connecting' || status === 'reconnecting' ? (
        <SectionCard>
          <Loading
            label={
              status === 'connecting'
                ? 'Connecting to the brace…'
                : 'Waiting for the brace to reconnect. This step starts again after that.'
            }
          />
        </SectionCard>
      ) : !ready ? (
        <SectionCard>
          <EmptyState
            icon={Cpu}
            title="No data source"
            description="Connect the brace or start demo mode, then work through the three steps."
          >
            {bluetooth && (
              <Button onClick={connect}>
                <Bluetooth aria-hidden="true" /> Connect brace
              </Button>
            )}
            <Button
              variant={bluetooth ? 'outline' : 'default'}
              onClick={() => void liveHub.startDemo()}
            >
              <PlayCircle aria-hidden="true" /> Try demo mode
            </Button>
          </EmptyState>
          {error && (
            <p role="alert" className="mt-2 text-center text-sm font-medium text-danger-ink">
              {error}
            </p>
          )}
        </SectionCard>
      ) : step < 3 ? (
        <SectionCard
          key={`${run}-${step}`}
          title={`Step ${step + 1} of 3 · ${STEPS[step]!.title}`}
          description={
            source === 'demo' ? 'Demo brace: it moves by itself for each step.' : undefined
          }
        >
          {step === 0 && <SensorStep onDone={() => setStep(1)} />}
          {step === 1 && (
            <StillStep
              onDone={(z) => {
                setZeroDeg(z);
                setStep(2);
              }}
            />
          )}
          {step === 2 && <BendStep onDone={finish} />}
        </SectionCard>
      ) : (
        <SectionCard title="Calibration complete">
          <div className="flex flex-col gap-4">
            <p role="status" className="flex items-center gap-2 font-medium text-success-ink">
              <CheckCircle2 className="size-5" aria-hidden="true" /> All three checks passed.
            </p>
            {calibration && (
              <dl className="grid gap-x-6 gap-y-3 text-sm sm:grid-cols-4">
                <div>
                  <dt className="text-muted-foreground">Device</dt>
                  <dd className="font-semibold">{calibration.deviceName ?? '—'}</dd>
                </div>
                <div>
                  <dt className="text-muted-foreground">Standing zero</dt>
                  <dd className="tnum font-semibold">{formatNumber(calibration.zeroDeg, 1)}°</dd>
                </div>
                <div>
                  <dt className="text-muted-foreground">Bend check peak</dt>
                  <dd className="tnum font-semibold">
                    {formatNumber(calibration.bendPeakDeg, 0)}°
                  </dd>
                </div>
                <div>
                  <dt className="text-muted-foreground">Calibrated at</dt>
                  <dd className="font-semibold">{formatDateTime(calibration.at)}</dd>
                </div>
              </dl>
            )}
            <div className="flex flex-wrap gap-2">
              <Button asChild>
                <Link to="/session/live">
                  Start live session <ArrowRight aria-hidden="true" />
                </Link>
              </Button>
              <Button variant="outline" onClick={again}>
                <RotateCcw aria-hidden="true" /> Calibrate again
              </Button>
            </div>
          </div>
        </SectionCard>
      )}
    </>
  );
}
