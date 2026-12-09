import {
  Activity,
  AlertTriangle,
  Footprints,
  Gauge,
  LineChart,
  MoveVertical,
  UserSearch,
} from 'lucide-react';
import { Link, useParams } from 'react-router';
import { EmptyState } from '@/components/EmptyState';
import { KpiCard } from '@/components/KpiCard';
import { PageHeader } from '@/components/PageHeader';
import { SectionCard } from '@/components/SectionCard';
import { Button } from '@/components/ui/button';
import { db, listPatients, type PatientRecord } from '@/data';
import { sideLabel } from '@/lib/format';
import { useLiveQuery } from '@/lib/useLiveQuery';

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

/** Progress across sessions for one patient (plan 3.6). Charts arrive in Prompt 6. */
export function ProgressPage() {
  const { pid } = useParams();
  const patientId = pid === undefined ? null : Number(pid);
  const { data } = useLiveQuery(async () => {
    if (patientId === null) return { patients: await listPatients(db), patient: null };
    const patient = Number.isInteger(patientId) ? await db.patients.get(patientId) : undefined;
    return { patients: [], patient: patient ?? null };
  }, [patientId]);

  if (data === undefined) return <p className="text-sm text-muted-foreground">Loading…</p>;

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

  const p = data.patient;
  return (
    <>
      <PageHeader
        title={`Progress · ${p.code}`}
        description={`${sideLabel(p.side)} · target peak swing flexion ≥ ${p.targets.swingMinDeg}°`}
      />
      <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <KpiCard label="Mean peak swing flexion" value={null} unit="°" icon={Gauge} />
        <KpiCard label="Fault rate" value={null} unit="%" icon={AlertTriangle} tone="warning" />
        <KpiCard label="Cadence" value={null} unit="steps/min" icon={Footprints} tone="accent" />
        <KpiCard label="Range of motion" value={null} unit="°" icon={MoveVertical} tone="success" />
      </div>
      <SectionCard title="Progress trend">
        <EmptyState
          icon={LineChart}
          title="Not enough sessions yet"
          description="Trends appear once this patient has at least two recorded sessions."
        >
          <Button asChild>
            <Link to="/session/live">
              <Activity aria-hidden="true" /> Record a session
            </Link>
          </Button>
        </EmptyState>
      </SectionCard>
    </>
  );
}
