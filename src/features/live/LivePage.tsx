import {
  Activity,
  Bluetooth,
  Crosshair,
  Flag,
  Pause,
  Play,
  PlayCircle,
  Square,
  Vibrate,
} from 'lucide-react';
import { useCallback, useEffect, useState } from 'react';
import { Link, useNavigate } from 'react-router';
import { ConnectionBadge } from '@/components/ConnectionBadge';
import { EmptyState } from '@/components/EmptyState';
import { PageHeader } from '@/components/PageHeader';
import { SectionCard } from '@/components/SectionCard';
import { Button } from '@/components/ui/button';
import { Label } from '@/components/ui/label';
import { Switch } from '@/components/ui/switch';
import { CUE_MODE } from '@/core/protocol';
import type { GaitPattern } from '@/core/sources';
import { isWebBluetoothSupported } from '@/lib/browser';
import { useConnection } from '@/store/connection';
import { liveHub } from '@/store/liveHub';
import { useSession } from '@/store/session';
import { AlertStack } from './AlertStack';
import { LiveKpis } from './LiveKpis';
import { LiveView } from './LiveView';
import { SessionSummary } from './SessionSummary';

const PATTERNS: { value: GaitPattern; label: string }[] = [
  { value: 'normal', label: 'Normal gait' },
  { value: 'stiff-knee', label: 'Stiff knee' },
  { value: 'hyperextension', label: 'Hyperextension' },
  { value: 'mixed', label: 'Mixed (cycles all three)' },
];

/** Space toggles start / pause unless focus is on a control that uses Space itself. */
function isTypingTarget(el: EventTarget | null): boolean {
  return (
    el instanceof HTMLElement &&
    !!el.closest('button, a, input, textarea, select, [role="switch"], [contenteditable="true"]')
  );
}

function DemoControls() {
  const [pattern, setPattern] = useState<GaitPattern>('normal');
  return (
    <div className="flex items-center gap-2">
      <Label htmlFor="demo-pattern" className="text-sm text-muted-foreground">
        Demo gait
      </Label>
      <select
        id="demo-pattern"
        value={pattern}
        onChange={(e) => {
          const p = e.target.value as GaitPattern;
          setPattern(p);
          liveHub.setDemoPattern(p);
        }}
        className="h-9 rounded-input border bg-card px-2 text-sm"
      >
        {PATTERNS.map((p) => (
          <option key={p.value} value={p.value}>
            {p.label}
          </option>
        ))}
      </select>
    </div>
  );
}

/** Live session (plan 3.4): dial + leg, 10 s chart, KPIs, alerts, recording controls. */
export function LivePage() {
  const status = useConnection((s) => s.status);
  const source = useConnection((s) => s.source);
  const recording = useSession((s) => s.recording);
  const cueOn = useSession((s) => s.targets.cueMode !== CUE_MODE.OFF);
  const patient = useSession((s) => s.patient);
  const navigate = useNavigate();
  const [stopping, setStopping] = useState(false);
  const [error, setError] = useState<string | null>(null);
  // A recording stays on screen (with Stop) even if the brace is lost for good.
  const streaming =
    status === 'connected' ||
    status === 'reconnecting' ||
    (status === 'lost' && recording !== 'idle');
  const bluetooth = isWebBluetoothSupported();

  const connect = () => {
    setError(null);
    liveHub
      .connectBrace()
      .catch((e: unknown) => setError(e instanceof Error ? e.message : String(e)));
  };

  const startDemo = () => {
    setError(null);
    liveHub.startDemo().catch((e: unknown) => setError(String(e)));
  };

  const toggle = useCallback(() => {
    if (!streaming) return;
    if (recording === 'recording') liveHub.pauseRecording();
    else liveHub.startRecording();
  }, [recording, streaming]);

  const stop = async () => {
    setStopping(true);
    setError(null);
    try {
      const result = await liveHub.stopRecording();
      // Stop opens the report (plan 3.4); if saving failed the summary below offers a retry.
      if (result?.sessionId) void navigate(`/session/${result.sessionId}`);
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
    } finally {
      setStopping(false);
    }
  };

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.code !== 'Space' || e.repeat || isTypingTarget(e.target)) return;
      e.preventDefault();
      toggle();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [toggle]);

  const active = recording !== 'idle';

  return (
    <>
      <PageHeader
        title="Live session"
        description={
          streaming
            ? 'Press Start (or Space) to record. Space pauses and resumes; Stop ends the session.'
            : 'Knee angle, gait events and faults in real time while the patient walks.'
        }
        eyebrow={<ConnectionBadge info={{ status, source }} />}
        actions={
          streaming ? (
            <>
              <Button variant="outline" asChild>
                <Link to="/calibrate">
                  <Crosshair aria-hidden="true" /> Calibrate
                </Link>
              </Button>
              {recording === 'recording' ? (
                <Button variant="secondary" onClick={toggle}>
                  <Pause aria-hidden="true" /> Pause
                </Button>
              ) : (
                <Button onClick={toggle}>
                  <Play aria-hidden="true" /> {recording === 'paused' ? 'Resume' : 'Start'}
                </Button>
              )}
              <Button variant="destructive" onClick={stop} disabled={!active || stopping}>
                <Square aria-hidden="true" /> {stopping ? 'Stopping…' : 'Stop'}
              </Button>
            </>
          ) : undefined
        }
      />

      {error && (
        <p role="alert" className="text-sm font-medium text-danger-ink">
          {error}
        </p>
      )}

      {!streaming ? (
        <SectionCard>
          <EmptyState
            icon={Activity}
            title="Nothing streaming"
            description="Connect the brace or start demo mode to see the live knee angle."
          >
            {bluetooth && (
              <Button onClick={connect} disabled={status === 'connecting'}>
                <Bluetooth aria-hidden="true" /> Connect brace
              </Button>
            )}
            <Button
              variant={bluetooth ? 'outline' : 'default'}
              onClick={startDemo}
              disabled={status === 'connecting'}
            >
              <PlayCircle aria-hidden="true" />{' '}
              {status === 'connecting' ? 'Connecting…' : 'Try demo mode'}
            </Button>
          </EmptyState>
        </SectionCard>
      ) : (
        <>
          <div className="flex flex-wrap items-center gap-x-6 gap-y-3 rounded-card border bg-card px-5 py-3 shadow-soft">
            <Button
              variant="outline"
              size="sm"
              onClick={() => liveHub.mark()}
              disabled={recording !== 'recording'}
            >
              <Flag aria-hidden="true" /> Mark event
            </Button>
            <div className="flex items-center gap-2">
              <Switch
                id="cue-toggle"
                checked={cueOn}
                onCheckedChange={(on) => liveHub.setCueEnabled(on)}
              />
              <Label htmlFor="cue-toggle" className="flex items-center gap-1.5 text-sm">
                <Vibrate className="size-4 text-muted-foreground" aria-hidden="true" /> Cues{' '}
                {cueOn ? 'on' : 'off'}
              </Label>
            </div>
            {!patient && (
              <p className="text-sm text-muted-foreground">
                No patient selected: the session is saved without one.{' '}
                <Link to="/patients" className="font-medium text-foreground underline">
                  Choose a patient
                </Link>
              </p>
            )}
            {source === 'demo' && (
              <div className="ml-auto">
                <DemoControls />
              </div>
            )}
          </div>
          <SessionSummary />
          <LiveView streaming={streaming} />
          <LiveKpis />
        </>
      )}
      <AlertStack />
    </>
  );
}
