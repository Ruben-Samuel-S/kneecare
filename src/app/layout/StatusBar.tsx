import {
  Battery,
  BatteryFull,
  BatteryLow,
  BatteryMedium,
  BatteryWarning,
  Moon,
  Sun,
  Timer,
  UserRound,
} from 'lucide-react';
import { useEffect, useState } from 'react';
import { Link } from 'react-router';
import { ConnectionBadge } from '@/components/ConnectionBadge';
import { Button } from '@/components/ui/button';
import { formatElapsed, sideLabel } from '@/lib/format';
import { cn } from '@/lib/utils';
import { useConnection } from '@/store/connection';
import { elapsedMs, useSession } from '@/store/session';
import { useSettings } from '@/store/settings';

function PatientChip() {
  const patient = useSession((s) => s.patient);
  return (
    <Link
      to="/patients"
      className="flex min-w-0 items-center gap-2 rounded-input px-2 py-1.5 text-sm hover:bg-muted"
    >
      <span className="hidden size-8 shrink-0 place-items-center rounded-full bg-primary/10 text-primary md:grid dark:bg-accent/15 dark:text-accent">
        <UserRound className="size-4" aria-hidden="true" />
      </span>
      <span className="min-w-0 leading-tight">
        <span className="block text-xs text-muted-foreground">Patient</span>
        <span className="block truncate font-semibold">
          {patient ? `${patient.code} · ${sideLabel(patient.side)}` : 'None selected'}
        </span>
      </span>
    </Link>
  );
}

/** Ticks once a second only while recording; nothing else re-renders. */
function SessionTimer() {
  const recording = useSession((s) => s.recording);
  const runningSince = useSession((s) => s.runningSince);
  const accumulatedMs = useSession((s) => s.accumulatedMs);
  const [now, setNow] = useState(() => Date.now());

  useEffect(() => {
    if (recording !== 'recording') return;
    const id = window.setInterval(() => setNow(Date.now()), 1000);
    return () => window.clearInterval(id);
  }, [recording]);

  const ms = elapsedMs({ recording, runningSince, accumulatedMs }, now);
  return (
    <span className="flex items-center gap-1.5 text-sm" title="Session time">
      <Timer className="size-4 text-muted-foreground" aria-hidden="true" />
      <span className="sr-only">Session time </span>
      <span className="tnum font-semibold">{formatElapsed(ms)}</span>
    </span>
  );
}

function RecIndicator() {
  const recording = useSession((s) => s.recording);
  const label =
    recording === 'recording' ? 'Recording' : recording === 'paused' ? 'Paused' : 'Not recording';
  return (
    <span
      className={cn(
        'flex items-center gap-1.5 rounded-full px-2.5 py-1 text-xs font-bold tracking-wide',
        recording === 'recording' && 'bg-danger/10 text-danger-ink',
        recording === 'paused' && 'bg-warning/15 text-warning-ink',
        recording === 'idle' && 'text-muted-foreground',
      )}
      role="status"
      aria-label={label}
    >
      <span
        className={cn(
          'size-2.5 rounded-full',
          recording === 'recording' && 'animate-pulse bg-danger',
          recording === 'paused' && 'bg-warning',
          recording === 'idle' && 'border-2 border-muted-foreground/50',
        )}
        aria-hidden="true"
      />
      <span aria-hidden="true">{recording === 'paused' ? 'PAUSED' : 'REC'}</span>
      {/* Text, not only aria-label: live regions announce changed content. */}
      <span className="sr-only">{label}</span>
    </span>
  );
}

function BatteryIndicator() {
  const battery = useConnection((s) => s.battery);
  const Icon =
    battery === null
      ? Battery
      : battery < 10
        ? BatteryWarning
        : battery < 30
          ? BatteryLow
          : battery < 70
            ? BatteryMedium
            : BatteryFull;
  const low = battery !== null && battery < 20;
  return (
    <span
      className={cn('flex items-center gap-1.5 text-sm', low && 'text-warning-ink')}
      title="Brace battery"
    >
      <Icon
        className={cn('size-5', battery === null ? 'text-muted-foreground' : '')}
        aria-hidden="true"
      />
      <span className="sr-only">Battery </span>
      <span className="tnum font-semibold">{battery === null ? '—' : `${battery}%`}</span>
      {low && <span className="sr-only">(low)</span>}
    </span>
  );
}

function ThemeToggle() {
  const theme = useSettings((s) => s.theme);
  const toggle = useSettings((s) => s.toggleTheme);
  return (
    <Button
      variant="ghost"
      size="icon"
      onClick={toggle}
      aria-label={theme === 'dark' ? 'Switch to light mode' : 'Switch to dark mode'}
    >
      {theme === 'dark' ? <Sun aria-hidden="true" /> : <Moon aria-hidden="true" />}
    </Button>
  );
}

/**
 * Always-visible top bar: patient, timer, REC, connection, battery (plan 2.2).
 * On phones it wraps to two rows: patient + connection, then the rest.
 */
export function StatusBar() {
  const status = useConnection((s) => s.status);
  const source = useConnection((s) => s.source);

  return (
    <header
      aria-label="Session status"
      className="sticky top-0 z-30 flex min-h-16 flex-wrap items-center gap-x-3 gap-y-1 border-b bg-card/90 px-3 py-2 backdrop-blur supports-[backdrop-filter]:bg-card/75 md:px-6 print:hidden"
    >
      <PatientChip />
      <div className="mx-1 hidden h-8 w-px bg-border md:block" aria-hidden="true" />
      <div className="order-2 flex items-center gap-3 px-2 md:order-none md:px-0">
        <SessionTimer />
        <RecIndicator />
      </div>
      <Link to="/device" className="order-1 ml-auto rounded-full md:order-none">
        <span className="sr-only">Device: </span>
        <ConnectionBadge info={{ status, source }} />
      </Link>
      <div className="order-3 ml-auto flex items-center gap-3 md:order-none md:ml-1">
        <BatteryIndicator />
        <ThemeToggle />
      </div>
    </header>
  );
}
