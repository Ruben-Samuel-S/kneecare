import {
  Activity,
  AlertTriangle,
  CheckCircle2,
  Download,
  FileSearch,
  Footprints,
  Gauge,
  MoveVertical,
  PlayCircle,
  Printer,
  Timer,
  Trash2,
} from 'lucide-react';
import { useMemo, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router';
import { ConfirmDialog } from '@/components/ConfirmDialog';
import { EmptyState } from '@/components/EmptyState';
import { KpiCard } from '@/components/KpiCard';
import { Loading, LoadError } from '@/components/LoadState';
import { PageHeader } from '@/components/PageHeader';
import { SectionCard } from '@/components/SectionCard';
import { StatusBadge } from '@/components/StatusBadge';
import { Button } from '@/components/ui/button';
import { samplesToCsv } from '@/core/sources';
import {
  db,
  deleteSession,
  getSessionReport,
  loadSessionSamples,
  type SessionReportData,
} from '@/data';
import { sessionFileStem, stridesToCsv } from '@/lib/csv';
import { downloadText } from '@/lib/download';
import { CUE_LABEL, formatDateTime, formatElapsed, formatNumber, sideLabel } from '@/lib/format';
import { compareTrend } from '@/lib/trend';
import { useLiveQuery } from '@/lib/useLiveQuery';
import { liveHub } from '@/store/liveHub';
import { useSession } from '@/store/session';
import { FaultTable } from './FaultTable';
import { GaitCycleChart, StrideTrendChart } from './ReportCharts';
import { gaitCycleRows, strideRows } from './reportModel';
import { SessionNotes } from './SessionNotes';

const SOURCE_LABEL = { ble: 'Bluetooth brace', demo: 'Demo brace', replay: 'Replay' } as const;

function durationMs(s: SessionReportData['session']): number {
  if (s.summary) return s.summary.durationS * 1000;
  return s.endedAt ? s.endedAt - s.startedAt : 0;
}

function NotFound() {
  return (
    <>
      <PageHeader title="Session report" />
      <SectionCard>
        <EmptyState
          icon={FileSearch}
          title="Session not found"
          description="This session isn't stored on this device. It may have been deleted, or recorded in another browser."
        >
          <Button asChild variant="outline">
            <Link to="/">Back to Home</Link>
          </Button>
        </EmptyState>
      </SectionCard>
    </>
  );
}

/** Session report (plan 3.5): header, KPIs vs last session, charts, faults, notes, export. */
export function ReportPage() {
  const { id } = useParams();
  const sessionId = Number(id);
  const valid = Number.isInteger(sessionId) && sessionId > 0;
  const { data, error } = useLiveQuery(
    async () => (valid ? await getSessionReport(db, sessionId) : null),
    [sessionId, valid],
  );

  if (data === undefined) {
    return (
      <>
        <PageHeader title="Session report" />
        {error ? <LoadError error={error} /> : <Loading />}
      </>
    );
  }
  if (data === null) return <NotFound />;
  return <Report data={data} />;
}

function Report({ data }: { data: SessionReportData }) {
  const { session, patient, strides, previous } = data;
  const navigate = useNavigate();
  const recording = useSession((s) => s.recording);
  const [busy, setBusy] = useState<'raw' | 'replay' | null>(null);
  const [error, setError] = useState<string | null>(null);

  const s = session.summary;
  const p = previous?.summary;
  const t = session.targetsUsed;
  const t0 = session.t0 ?? strides[0]?.tStart ?? 0;
  const gaitRows = useMemo(() => gaitCycleRows(session.gaitCycle), [session.gaitCycle]);
  const rows = useMemo(() => strideRows(strides), [strides]);
  const stem = sessionFileStem(patient?.code ?? null, session.startedAt);
  const against = previous ? `last session (${formatDateTime(previous.startedAt)})` : '';

  const exportStrides = () => downloadText(`${stem}-strides.csv`, stridesToCsv(strides, t0));

  const exportRaw = async () => {
    setBusy('raw');
    setError(null);
    try {
      const { samples } = await loadSessionSamples(db, session.id);
      if (!samples.length) throw new Error('This session has no raw samples');
      downloadText(`${stem}-samples.csv`, samplesToCsv(samples));
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
    } finally {
      setBusy(null);
    }
  };

  const replay = async () => {
    setBusy('replay');
    setError(null);
    try {
      const { samples } = await loadSessionSamples(db, session.id);
      useSession.getState().setTargets(session.targetsUsed);
      await liveHub.startReplay(samples, {
        name: `Replay · ${patient?.code ?? 'session'} · ${formatDateTime(session.startedAt)}`,
      });
      void navigate('/session/live');
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
      setBusy(null);
    }
  };

  const remove = async () => {
    await deleteSession(db, session.id);
    void navigate(patient ? `/progress/${patient.id}` : '/');
  };

  const cal = session.calibration;
  const details: [string, React.ReactNode][] = [
    ['Patient', patient ? `${patient.code} · ${sideLabel(patient.side)}` : 'No patient'],
    ['Date', formatDateTime(session.startedAt)],
    ['Duration', formatElapsed(durationMs(session))],
    [
      'Device',
      `${SOURCE_LABEL[session.source]}${session.deviceName ? ` · ${session.deviceName}` : ''}${session.fw ? ` · fw ${session.fw}` : ''}`,
    ],
    [
      'Calibration',
      cal ? (
        <StatusBadge tone="success">
          Calibrated · zero {formatNumber(cal.zeroDeg, 1)}°, bend {formatNumber(cal.bendPeakDeg)}°
        </StatusBadge>
      ) : (
        <StatusBadge tone="warning">Not calibrated in this session</StatusBadge>
      ),
    ],
    [
      'Targets',
      `Swing ≥ ${t.swingMinDeg}° · hyperext. limit ${t.hyperLimitDeg}° · cue ${CUE_LABEL[t.cueMode].toLowerCase()}`,
    ],
  ];

  return (
    <>
      <PageHeader
        title={`Session report${patient ? ` · ${patient.code}` : ''}`}
        description={`${formatDateTime(session.startedAt)} · ${formatElapsed(durationMs(session))} · ${formatNumber(s?.strideCount ?? 0)} strides`}
        actions={
          <div className="flex flex-wrap gap-2 print:hidden">
            <Button
              variant="outline"
              onClick={replay}
              disabled={busy !== null || recording !== 'idle'}
              title={recording !== 'idle' ? 'Stop the recording first' : undefined}
            >
              <PlayCircle aria-hidden="true" /> {busy === 'replay' ? 'Loading…' : 'Replay'}
            </Button>
            <Button variant="outline" onClick={exportStrides} disabled={!strides.length}>
              <Download aria-hidden="true" /> Strides CSV
            </Button>
            <Button variant="outline" onClick={exportRaw} disabled={busy !== null}>
              <Download aria-hidden="true" /> {busy === 'raw' ? 'Preparing…' : 'Raw samples CSV'}
            </Button>
            <Button onClick={() => window.print()}>
              <Printer aria-hidden="true" /> Save as PDF
            </Button>
          </div>
        }
      />

      {error && (
        <p role="alert" className="text-sm font-medium text-danger-ink">
          {error}
        </p>
      )}

      <SectionCard title="Session details">
        <dl className="grid gap-x-6 gap-y-4 text-sm sm:grid-cols-2 lg:grid-cols-3 print:grid-cols-3">
          {details.map(([k, v]) => (
            <div key={k} className="flex flex-col gap-1">
              <dt className="text-muted-foreground">{k}</dt>
              <dd className="font-semibold">{v}</dd>
            </div>
          ))}
        </dl>
      </SectionCard>

      <section aria-label="Key numbers" className="flex flex-col gap-2">
        <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3 print:grid-cols-3">
          <KpiCard
            label="Mean peak swing flexion"
            value={s?.meanPeakSwingDeg ?? null}
            decimals={1}
            unit="°"
            icon={Gauge}
            hint="Highest knee bend while the foot is off the ground, averaged over valid strides."
            trend={compareTrend(s?.meanPeakSwingDeg, p?.meanPeakSwingDeg, {
              unit: '°',
              decimals: 1,
              better: 'up',
              against,
            })}
          />
          <KpiCard
            label="Fault rate"
            value={s?.faultRatePct ?? null}
            unit="%"
            icon={AlertTriangle}
            tone="warning"
            hint="Share of valid strides with a stiff-knee or hyperextension fault."
            trend={compareTrend(s?.faultRatePct, p?.faultRatePct, {
              unit: ' pts',
              better: 'down',
              flatBelow: 1,
              against,
            })}
          />
          <KpiCard
            label="Cadence"
            value={s?.meanCadence ?? null}
            unit="steps/min"
            icon={Footprints}
            tone="accent"
            trend={compareTrend(s?.meanCadence, p?.meanCadence, {
              unit: ' steps/min',
              flatBelow: 1,
              against,
            })}
          />
          <KpiCard
            label="Range of motion"
            value={s?.meanRomDeg ?? null}
            decimals={1}
            unit="°"
            icon={MoveVertical}
            tone="success"
            hint="Largest minus smallest knee angle in a stride, averaged."
            trend={compareTrend(s?.meanRomDeg, p?.meanRomDeg, {
              unit: '°',
              decimals: 1,
              better: 'up',
              against,
            })}
          />
          <KpiCard
            label="Stance"
            value={s?.meanStancePct ?? null}
            unit="% of stride"
            icon={Timer}
            hint="Share of each stride with the foot on the ground (typically about 60%)."
            trend={compareTrend(s?.meanStancePct, p?.meanStancePct, { unit: ' pts', against })}
          />
          <KpiCard
            label="Strides"
            value={s?.strideCount ?? null}
            icon={Activity}
            tone="accent"
            hint="Valid strides (heel strike to heel strike) used for the numbers above."
            trend={
              s && s.totalStrides > s.strideCount
                ? {
                    direction: 'flat',
                    text: `${s.totalStrides - s.strideCount} implausible strides left out`,
                  }
                : undefined
            }
          />
        </div>
        <p className="text-xs text-muted-foreground">
          {previous
            ? `Arrows compare with this patient's previous session (${formatDateTime(previous.startedAt)}).`
            : patient
              ? 'First session for this patient: nothing to compare with yet.'
              : 'No patient on this session, so there is no previous session to compare with.'}
        </p>
      </section>

      <div className="grid gap-6 xl:grid-cols-2 print:grid-cols-1">
        <SectionCard
          title="Gait-cycle curve"
          description={`Mean knee angle from heel strike (0%) to the next heel strike (100%), ${session.gaitCycle?.n ?? 0} strides.`}
        >
          {gaitRows.length ? (
            <GaitCycleChart
              rows={gaitRows}
              targetDeg={t.swingMinDeg}
              toeOffPct={s?.meanStancePct ?? null}
              strides={session.gaitCycle?.n ?? 0}
            />
          ) : (
            <EmptyState
              icon={Activity}
              title="No strides"
              description="The curve needs at least one valid stride."
            />
          )}
        </SectionCard>
        <SectionCard
          title="Peak swing flexion per stride"
          description="Each valid stride in order. Red dots are strides with a fault."
        >
          {rows.length ? (
            <StrideTrendChart rows={rows} targetDeg={t.swingMinDeg} />
          ) : (
            <EmptyState
              icon={Activity}
              title="No strides"
              description="Walk for a few strides while recording to fill this chart."
            />
          )}
        </SectionCard>
      </div>

      <div className="grid gap-6 xl:grid-cols-2 print:grid-cols-1">
        <SectionCard
          title="Faults"
          description={`${s?.stiffKneeCount ?? 0} stiff knee · ${s?.hyperextensionCount ?? 0} hyperextension. Times are from the start of the recording.`}
          flush
          actions={
            s && s.stiffKneeCount + s.hyperextensionCount === 0 ? (
              <StatusBadge tone="success" icon={CheckCircle2}>
                No faults
              </StatusBadge>
            ) : undefined
          }
        >
          <FaultTable faults={session.faults ?? []} t0={t0} />
        </SectionCard>
        <SectionCard title="Therapist notes">
          <SessionNotes sessionId={session.id} initial={session.notes} />
        </SectionCard>
      </div>

      <div className="flex flex-wrap items-center gap-3 print:hidden">
        {patient && (
          <Button variant="outline" asChild>
            <Link to={`/progress/${patient.id}`}>Progress of {patient.code}</Link>
          </Button>
        )}
        <Button variant="outline" asChild>
          <Link to={`/validate?session=${session.id}`}>Validate this session</Link>
        </Button>
        <ConfirmDialog
          trigger={
            <Button variant="ghost" className="text-danger-ink">
              <Trash2 aria-hidden="true" /> Delete session
            </Button>
          }
          title="Delete this session?"
          description="The report, strides and raw data of this session are removed from this device. It cannot be undone."
          confirmLabel="Delete session"
          destructive
          onConfirm={remove}
        />
      </div>
      <p className="hidden text-xs text-muted-foreground print:block">
        KNEECARE · Smart Knee Orthosis · session {session.id}. Data stays on the device it was
        recorded on.
      </p>
    </>
  );
}
