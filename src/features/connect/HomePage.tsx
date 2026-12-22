import {
  Activity,
  ArrowRight,
  Bluetooth,
  ClipboardList,
  Footprints,
  HardDriveDownload,
  PlayCircle,
  Users,
} from 'lucide-react';
import { useEffect, useState } from 'react';
import { Link, useNavigate } from 'react-router';
import { useShallow } from 'zustand/react/shallow';
import { BluetoothUnsupported } from '@/components/BluetoothUnsupported';
import { ConnectionBadge } from '@/components/ConnectionBadge';
import { EmptyState } from '@/components/EmptyState';
import { KpiCard } from '@/components/KpiCard';
import { Loading, LoadError } from '@/components/LoadState';
import { SectionCard } from '@/components/SectionCard';
import { Button } from '@/components/ui/button';
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '@/components/ui/table';
// Direct imports keep the backup/validation code (Zod) out of the first page's bundle.
import { db } from '@/data/db';
import { countBraceSessionsSince, getHomeStats, getRecentSessions } from '@/data/queries';
import { isWebBluetoothSupported } from '@/lib/browser';
import { formatDateTime, formatElapsed, formatNumber } from '@/lib/format';
import { isBackupDue } from '@/lib/storage';
import { useLiveQuery } from '@/lib/useLiveQuery';
import { useConnection } from '@/store/connection';
import { connectBrace, disconnectLive, preloadLive, startDemo } from '@/store/liveActions';
import { useSettings } from '@/store/settings';
import { HeroIllustration } from './HeroIllustration';

/** Signal state for the device card: link state plus whether data is actually arriving. */
function signalLabel(status: string, rateHz: number | null): string {
  if (status === 'reconnecting') return 'Reconnecting';
  if (status === 'lost') return 'Lost';
  if (status === 'connecting') return 'Connecting';
  if (rateHz === null) return 'Waiting for data';
  return rateHz >= 20 ? 'Good' : rateHz > 0 ? 'Weak' : 'No data';
}

function DeviceCard() {
  const c = useConnection(
    useShallow((s) => ({
      status: s.status,
      source: s.source,
      deviceName: s.deviceName,
      firmware: s.firmware,
      battery: s.battery,
      packetRateHz: s.packetRateHz,
      calibrated: s.calibrated,
    })),
  );

  if (c.status === 'disconnected') {
    return (
      <SectionCard title="Device" className="h-full">
        <EmptyState
          as="h3"
          icon={Bluetooth}
          title="No brace connected"
          description="Switch the brace on, then connect. Its battery and firmware show here."
          className="py-6"
        />
      </SectionCard>
    );
  }

  const rows: [string, string][] = [
    ['Name', c.deviceName ?? '—'],
    ['Battery', c.battery === null ? '—' : `${c.battery}%`],
    ['Firmware', c.firmware ?? '—'],
    ['Packet rate', c.packetRateHz === null ? '—' : `${formatNumber(c.packetRateHz)} Hz`],
    ['Signal', signalLabel(c.status, c.packetRateHz)],
    ['Calibrated', c.calibrated === null ? '—' : c.calibrated ? 'Yes' : 'No'],
  ];
  return (
    <SectionCard title="Device" actions={<ConnectionBadge info={c} />} className="h-full">
      <dl className="grid grid-cols-2 gap-x-4 gap-y-3 text-sm">
        {rows.map(([k, v]) => (
          <div key={k}>
            <dt className="text-muted-foreground">{k}</dt>
            <dd className="tnum font-semibold">{v}</dd>
          </div>
        ))}
      </dl>
      <div className="mt-5 flex flex-wrap gap-2">
        <Button asChild size="sm">
          <Link to="/session/live">
            Open live session <ArrowRight aria-hidden="true" />
          </Link>
        </Button>
        <Button size="sm" variant="outline" onClick={() => void disconnectLive()}>
          Disconnect
        </Button>
      </div>
    </SectionCard>
  );
}

/** Shown when walks recorded with the brace exist only in this browser. */
function BackupReminder() {
  const lastBackupAt = useSettings((s) => s.lastBackupAt);
  const { data: count = 0 } = useLiveQuery(
    () => countBraceSessionsSince(db, lastBackupAt),
    [lastBackupAt],
  );
  if (!isBackupDue(count, lastBackupAt)) return null;
  return (
    <section
      aria-label="Backup reminder"
      className="flex flex-wrap items-center gap-x-4 gap-y-3 rounded-card border border-warning/40 bg-warning/10 px-5 py-4 text-sm"
    >
      <HardDriveDownload className="size-5 shrink-0 text-warning-ink" aria-hidden="true" />
      <p className="min-w-44 flex-1">
        <span className="font-semibold">
          {count} brace {count === 1 ? 'session has' : 'sessions have'} no backup.
        </span>{' '}
        {lastBackupAt === null
          ? `${count === 1 ? 'It is' : 'They are'} stored only in this browser.`
          : `Last backup: ${formatDateTime(lastBackupAt)}.`}
      </p>
      <Button asChild size="sm" variant="outline">
        <Link to="/settings">
          Back up in Settings <ArrowRight aria-hidden="true" />
        </Link>
      </Button>
    </section>
  );
}

function RecentSessions({ onDemo }: { onDemo: () => void }) {
  const { data: rows, error } = useLiveQuery(() => getRecentSessions(db, 5), []);

  return (
    <SectionCard
      title="Recent sessions"
      description="The last five walks recorded on this device."
      flush
    >
      {rows === undefined ? (
        error ? (
          <LoadError error={error} className="mx-5 mb-5" />
        ) : (
          <Loading className="px-5 pb-5" />
        )
      ) : rows.length === 0 ? (
        <EmptyState
          as="h3"
          icon={ClipboardList}
          title="No sessions yet"
          description="Record a walk in demo mode or with the brace. Each session and its report appear here."
        >
          <Button variant="outline" onClick={onDemo}>
            <PlayCircle aria-hidden="true" /> Try demo mode
          </Button>
        </EmptyState>
      ) : (
        <Table>
          <TableHeader>
            <TableRow>
              <TableHead className="pl-5">Patient</TableHead>
              <TableHead>Date</TableHead>
              <TableHead className="text-right">Duration</TableHead>
              <TableHead className="text-right">Strides</TableHead>
              <TableHead className="pr-5 text-right">Fault rate</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {rows.map((r) => (
              <TableRow key={r.id}>
                <TableCell className="pl-5 font-medium">
                  <Link to={`/session/${r.id}`} className="hover:underline">
                    {r.patientCode ?? 'No patient'}
                  </Link>
                </TableCell>
                <TableCell>{formatDateTime(r.startedAt)}</TableCell>
                <TableCell className="text-right tnum">
                  {r.durationS === null ? '—' : formatElapsed(r.durationS * 1000)}
                </TableCell>
                <TableCell className="text-right tnum">{formatNumber(r.strides)}</TableCell>
                <TableCell className="pr-5 text-right tnum">
                  {r.faultRatePct === null ? '—' : `${formatNumber(r.faultRatePct)}%`}
                </TableCell>
              </TableRow>
            ))}
          </TableBody>
        </Table>
      )}
    </SectionCard>
  );
}

/** Home (plan 3.1): connect / demo, device card, real counts, recent sessions. */
export function HomePage() {
  const navigate = useNavigate();
  const connected = useConnection((s) => s.status !== 'disconnected');
  const { data: stats } = useLiveQuery(() => getHomeStats(db), []);
  const connecting = useConnection((s) => s.status === 'connecting');
  const bluetooth = isWebBluetoothSupported();
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    document.title = 'KNEECARE · Smart Knee Orthosis';
    // Load the live engine early so "Connect brace" opens the chooser straight away.
    if (bluetooth) preloadLive();
  }, [bluetooth]);

  const connect = () => {
    setError(null);
    connectBrace().catch((e: unknown) => setError(e instanceof Error ? e.message : String(e)));
  };

  const tryDemo = () => {
    void startDemo();
    void navigate('/session/live');
  };

  return (
    <>
      <div className="grid gap-6 lg:grid-cols-3">
        <section className="relative overflow-hidden rounded-card border bg-gradient-to-br from-card via-card to-accent/10 shadow-soft lg:col-span-2">
          <div className="relative z-10 flex flex-col gap-5 p-6 md:p-8 md:pr-[42%] lg:pr-8 xl:pr-[42%]">
            <div>
              <p className="text-sm font-semibold tracking-wide text-info-ink uppercase">
                Smart Knee Orthosis
              </p>
              <h1 className="mt-2 text-3xl font-extrabold tracking-tight text-primary md:text-4xl dark:text-foreground">
                Walk smarter.
                <br />
                Recover better.
              </h1>
              <p className="mt-3 max-w-md text-muted-foreground">
                Real-time gait monitoring and feedback for knee rehabilitation.
              </p>
            </div>

            {connected ? (
              <div className="flex flex-wrap gap-3">
                <Button asChild size="lg">
                  <Link to="/session/live">
                    Start session <ArrowRight aria-hidden="true" />
                  </Link>
                </Button>
                <Button asChild size="lg" variant="outline">
                  <Link to="/calibrate">Calibrate</Link>
                </Button>
              </div>
            ) : (
              <div className="flex flex-col gap-3">
                <div className="flex flex-wrap gap-3">
                  {bluetooth && (
                    <Button size="lg" onClick={connect} disabled={connecting}>
                      <Bluetooth aria-hidden="true" />{' '}
                      {connecting ? 'Connecting…' : 'Connect brace'}
                    </Button>
                  )}
                  <Button size="lg" variant={bluetooth ? 'outline' : 'default'} onClick={tryDemo}>
                    <PlayCircle aria-hidden="true" /> Try demo mode
                  </Button>
                </div>
                {error && (
                  <p role="alert" className="text-sm font-medium text-danger-ink">
                    {error}
                  </p>
                )}
                {!bluetooth && <BluetoothUnsupported className="max-w-lg" />}
              </div>
            )}
          </div>
          <HeroIllustration className="pointer-events-none absolute top-1/2 right-0 hidden h-[115%] max-w-[45%] -translate-y-1/2 md:block lg:hidden xl:block" />
        </section>

        <DeviceCard />
      </div>

      <BackupReminder />

      <div className="grid gap-4 sm:grid-cols-3">
        <KpiCard label="Patients" value={stats?.patients ?? null} icon={Users} />
        <KpiCard label="Sessions" value={stats?.sessions ?? null} icon={Activity} tone="accent" />
        <KpiCard
          label="Strides this week"
          value={stats?.stridesThisWeek ?? null}
          icon={Footprints}
          tone="success"
          hint="Valid strides recorded in the last 7 days"
        />
      </div>

      <RecentSessions onDemo={tryDemo} />
    </>
  );
}
