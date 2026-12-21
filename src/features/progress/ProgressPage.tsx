import {
  Activity,
  AlertTriangle,
  FileText,
  Footprints,
  Gauge,
  LineChart,
  MoveVertical,
  UserSearch,
} from 'lucide-react';
import { useMemo } from 'react';
import { Link, useParams } from 'react-router';
import { EmptyState } from '@/components/EmptyState';
import { KpiCard } from '@/components/KpiCard';
import { Loading, LoadError } from '@/components/LoadState';
import { PageHeader } from '@/components/PageHeader';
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
import {
  db,
  listPatients,
  listPatientSessions,
  type PatientRecord,
  type SessionRecord,
} from '@/data';
import { formatDateTime, formatElapsed, formatNumber, sideLabel } from '@/lib/format';
import { compareTrend } from '@/lib/trend';
import { useLiveQuery } from '@/lib/useLiveQuery';
import { TrendChart, type TrendPoint } from './TrendChart';

const SHORT_DATE = new Intl.DateTimeFormat('en-GB', { day: 'numeric', month: 'short' });
const SOURCE_LABEL = { ble: 'Brace', demo: 'Demo', replay: 'Replay' } as const;

function PatientPicker({ patients }: { patients: PatientRecord[] }) {
  if (patients.length === 0) {
    return (
      <SectionCard>
        <EmptyState
          icon={UserSearch}
          title="No patients yet"
          description="Progress is tracked per patient. Add a patient and record a few sessions to see trends."
        >
          <Button asChild variant="outline">
            <Link to="/patients">Go to Patients</Link>
          </Button>
        </EmptyState>
      </SectionCard>
    );
  }
  return (
    <SectionCard title="Choose a patient">
      <ul className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
        {patients.map((p) => (
          <li key={p.id}>
            <Link
              to={`/progress/${p.id}`}
              className="flex items-center justify-between rounded-input border p-4 hover:bg-muted"
            >
              <span className="font-semibold">{p.code}</span>
              <span className="text-sm text-muted-foreground">{sideLabel(p.side)}</span>
            </Link>
          </li>
        ))}
      </ul>
    </SectionCard>
  );
}

type Metric = 'meanPeakSwingDeg' | 'faultRatePct' | 'meanCadence' | 'meanRomDeg';

function trendPoints(sessions: readonly SessionRecord[], key: Metric): TrendPoint[] {
  return sessions.map((s, i) => ({
    n: i + 1,
    label: SHORT_DATE.format(s.startedAt),
    date: formatDateTime(s.startedAt),
    value: s.summary?.[key] ?? null,
  }));
}

/** Progress across sessions for one patient (plan 3.6): KPIs, four trends, session list. */
export function ProgressPage() {
  const { pid } = useParams();
  const patientId = pid === undefined ? null : Number(pid);
  const { data, error } = useLiveQuery(async () => {
    if (patientId === null) {
      return { patients: await listPatients(db), patient: null, sessions: [] };
    }
    const patient = Number.isInteger(patientId) ? await db.patients.get(patientId) : undefined;
    const sessions = patient ? await listPatientSessions(db, patient.id) : [];
    return { patients: [], patient: patient ?? null, sessions };
  }, [patientId]);

  if (data === undefined) {
    return (
      <>
        <PageHeader title="Rehabilitation progress" />
        {error ? <LoadError error={error} /> : <Loading />}
      </>
    );
  }

  if (patientId === null) {
    return (
      <>
        <PageHeader
          title="Rehabilitation progress"
          description="Peak swing flexion, fault rate, cadence and range of motion across sessions."
        />
        <PatientPicker patients={data.patients} />
      </>
    );
  }

  if (!data.patient) {
    return (
      <>
        <PageHeader title="Rehabilitation progress" />
        <SectionCard>
          <EmptyState
            icon={UserSearch}
            title="Patient not found"
            description="This patient isn't stored on this device."
          >
            <Button asChild variant="outline">
              <Link to="/progress">Choose another patient</Link>
            </Button>
          </EmptyState>
        </SectionCard>
      </>
    );
  }

  return <PatientProgress patient={data.patient} sessions={data.sessions} />;
}

function PatientProgress({
  patient: p,
  sessions,
}: {
  patient: PatientRecord;
  sessions: SessionRecord[];
}) {
  const withData = useMemo(
    () => sessions.filter((s) => s.summary && s.summary.strideCount > 0),
    [sessions],
  );
  const first = withData[0]?.summary;
  const latest = withData.at(-1)?.summary;
  const many = withData.length >= 2;
  const against = many ? `first session (${SHORT_DATE.format(withData[0]!.startedAt)})` : '';
  const trend = (
    key: Metric,
    spec: Parameters<typeof compareTrend>[2],
  ): ReturnType<typeof compareTrend> =>
    many ? compareTrend(latest?.[key], first?.[key], { ...spec, against }) : undefined;

  const points = useMemo(
    () => ({
      swing: trendPoints(withData, 'meanPeakSwingDeg'),
      faults: trendPoints(withData, 'faultRatePct'),
      cadence: trendPoints(withData, 'meanCadence'),
      rom: trendPoints(withData, 'meanRomDeg'),
    }),
    [withData],
  );

  return (
    <>
      <PageHeader
        title={`Progress · ${p.code}`}
        description={`${sideLabel(p.side)} · target peak swing flexion ≥ ${p.targets.swingMinDeg}° · ${sessions.length} session${sessions.length === 1 ? '' : 's'}`}
        actions={
          <Button asChild variant="outline">
            <Link to="/patients">All patients</Link>
          </Button>
        }
      />

      <section aria-label="Latest session" className="flex flex-col gap-2">
        <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
          <KpiCard
            label="Mean peak swing flexion"
            value={latest?.meanPeakSwingDeg ?? null}
            decimals={1}
            unit="°"
            icon={Gauge}
            trend={trend('meanPeakSwingDeg', { unit: '°', decimals: 1, better: 'up' })}
          />
          <KpiCard
            label="Fault rate"
            value={latest?.faultRatePct ?? null}
            unit="%"
            icon={AlertTriangle}
            tone="warning"
            trend={trend('faultRatePct', { unit: ' pts', better: 'down', flatBelow: 1 })}
          />
          <KpiCard
            label="Cadence"
            value={latest?.meanCadence ?? null}
            unit="steps/min"
            icon={Footprints}
            tone="accent"
            trend={trend('meanCadence', { unit: ' steps/min', flatBelow: 1 })}
          />
          <KpiCard
            label="Range of motion"
            value={latest?.meanRomDeg ?? null}
            decimals={1}
            unit="°"
            icon={MoveVertical}
            tone="success"
            trend={trend('meanRomDeg', { unit: '°', decimals: 1, better: 'up' })}
          />
        </div>
        <p className="text-xs text-muted-foreground">
          {withData.length === 0
            ? 'No sessions with strides yet.'
            : many
              ? 'Latest session; arrows compare with the first session.'
              : 'Latest session. Arrows appear from the second session.'}
        </p>
      </section>

      {many ? (
        <div className="grid gap-6 lg:grid-cols-2">
          <SectionCard title="Mean peak swing flexion" description="Degrees, per session">
            <TrendChart
              title="Mean peak swing flexion"
              points={points.swing}
              unit="°"
              decimals={1}
              target={{ value: p.targets.swingMinDeg, label: `Target ${p.targets.swingMinDeg}°` }}
            />
          </SectionCard>
          <SectionCard title="Fault rate" description="% of valid strides with a fault">
            <TrendChart title="Fault rate" points={points.faults} unit="%" />
          </SectionCard>
          <SectionCard title="Cadence" description="Steps per minute">
            <TrendChart title="Cadence" points={points.cadence} unit=" steps/min" />
          </SectionCard>
          <SectionCard title="Range of motion" description="Degrees, per session">
            <TrendChart title="Range of motion" points={points.rom} unit="°" decimals={1} />
          </SectionCard>
        </div>
      ) : (
        <SectionCard title="Progress trend">
          <EmptyState
            icon={LineChart}
            title="Not enough sessions yet"
            description={`Trends appear once ${p.code} has at least two recorded sessions with strides.`}
          >
            <Button asChild>
              <Link to="/session/live">
                <Activity aria-hidden="true" /> Record a session
              </Link>
            </Button>
          </EmptyState>
        </SectionCard>
      )}

      <SectionCard title="Sessions" description="Newest first. Open one for its full report." flush>
        {sessions.length === 0 ? (
          <EmptyState
            icon={FileText}
            title="No sessions yet"
            description={`Select ${p.code} on the Patients page, then record a live session.`}
          />
        ) : (
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead className="pl-5">Date</TableHead>
                <TableHead>Source</TableHead>
                <TableHead className="text-right">Duration</TableHead>
                <TableHead className="text-right">Strides</TableHead>
                <TableHead className="text-right">Peak swing</TableHead>
                <TableHead className="text-right">Fault rate</TableHead>
                <TableHead className="pr-5 text-right">Cadence</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {[...sessions].reverse().map((s) => (
                <TableRow key={s.id}>
                  <TableCell className="pl-5 font-semibold">
                    <Link to={`/session/${s.id}`} className="hover:underline">
                      {formatDateTime(s.startedAt)}
                    </Link>
                  </TableCell>
                  <TableCell>{SOURCE_LABEL[s.source]}</TableCell>
                  <TableCell className="text-right tnum">
                    {formatElapsed((s.summary?.durationS ?? 0) * 1000)}
                  </TableCell>
                  <TableCell className="text-right tnum">
                    {formatNumber(s.summary?.strideCount)}
                  </TableCell>
                  <TableCell className="text-right tnum">
                    {s.summary?.meanPeakSwingDeg == null
                      ? '—'
                      : `${formatNumber(s.summary.meanPeakSwingDeg, 1)}°`}
                  </TableCell>
                  <TableCell className="text-right tnum">
                    {s.summary?.faultRatePct == null
                      ? '—'
                      : `${formatNumber(s.summary.faultRatePct)}%`}
                  </TableCell>
                  <TableCell className="pr-5 text-right tnum">
                    {formatNumber(s.summary?.meanCadence)}
                  </TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        )}
      </SectionCard>
    </>
  );
}
