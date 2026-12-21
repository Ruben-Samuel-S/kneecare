import { ListChecks } from 'lucide-react';
import { useEffect, useState } from 'react';
import { Link, useSearchParams } from 'react-router';
import { EmptyState } from '@/components/EmptyState';
import { Loading, LoadError } from '@/components/LoadState';
import { PageHeader } from '@/components/PageHeader';
import { SectionCard } from '@/components/SectionCard';
import { Button } from '@/components/ui/button';
import { Label } from '@/components/ui/label';
import { NativeSelect } from '@/components/ui/native-select';
import { db, getRecentSessions, loadSessionSamples, type SessionRow } from '@/data';
import { formatDateTime, formatElapsed } from '@/lib/format';
import { useLiveQuery } from '@/lib/useLiveQuery';
import { Comparison, type ComparisonProps } from './Comparison';
import { RunHistory } from './RunHistory';

const SOURCE_LABEL = { ble: 'brace', demo: 'demo', replay: 'replay' } as const;

function sessionLabel(s: SessionRow): string {
  return [
    s.patientCode ?? 'No patient',
    formatDateTime(s.startedAt),
    ...(s.durationS === null ? [] : [formatElapsed(s.durationS * 1000)]),
    SOURCE_LABEL[s.source],
  ].join(' · ');
}

async function loadSession(id: number): Promise<ComparisonProps | null> {
  const session = await db.sessions.get(id);
  if (!session) return null;
  const { samples } = await loadSessionSamples(db, id);
  const patient = session.patientId === null ? null : await db.patients.get(session.patientId);
  return { session, samples, patientCode: patient?.code ?? null };
}

/**
 * Loads the raw samples of the chosen session, then hands over to the comparison. Loaded once,
 * not as a live query: a recording never changes, and decoding a long one again is slow.
 */
function SessionComparison({ id }: { id: number }) {
  const [{ data, error }, setState] = useState<{
    data?: ComparisonProps | null;
    error?: unknown;
  }>({});

  useEffect(() => {
    let current = true;
    loadSession(id).then(
      (data) => current && setState({ data }),
      (error: unknown) => current && setState({ error }),
    );
    return () => {
      current = false;
    };
  }, [id]);

  if (error) {
    return (
      <p role="alert" className="text-sm font-medium text-danger-ink">
        Could not load this session: {error instanceof Error ? error.message : String(error)}
      </p>
    );
  }
  if (data === undefined) return <Loading label="Loading the recording…" />;
  if (!data || data.samples.length < 2) {
    return (
      <SectionCard>
        <EmptyState
          icon={ListChecks}
          title={data ? 'No raw data in this session' : 'Session not found'}
          description="Choose another session to compare."
        />
      </SectionCard>
    );
  }
  return <Comparison {...data} />;
}

/** Validation tool (plan 3.7): brace vs Kinovea video or goniometer. */
export function ValidatePage() {
  const { data: sessions, error } = useLiveQuery(() => getRecentSessions(db, 500), []);
  const [params, setParams] = useSearchParams();
  const id = Number(params.get('session')) || null;

  return (
    <>
      <PageHeader
        title="Validation"
        description="Check the brace's knee angle against a reference: video analysis (Kinovea) or a goniometer."
      />

      <SectionCard
        title="1. Choose a session"
        description="For video, film from the side while recording. A quick knee bend at the start helps to align the clocks."
      >
        {sessions === undefined ? (
          error ? (
            <LoadError error={error} />
          ) : (
            <Loading />
          )
        ) : sessions.length === 0 ? (
          <EmptyState
            icon={ListChecks}
            title="No recorded sessions"
            description="Record a session first, ideally filmed from the side, then come back to compare."
          >
            <Button asChild>
              <Link to="/session/live">Record a session</Link>
            </Button>
          </EmptyState>
        ) : (
          <div className="flex max-w-xl flex-col gap-1.5">
            <Label htmlFor="validate-session">Recorded session</Label>
            <NativeSelect
              id="validate-session"
              value={id ?? ''}
              onChange={(e) =>
                setParams(e.target.value ? { session: e.target.value } : {}, { replace: true })
              }
            >
              <option value="">Choose a session…</option>
              {sessions.map((s) => (
                <option key={s.id} value={s.id}>
                  {sessionLabel(s)}
                </option>
              ))}
            </NativeSelect>
          </div>
        )}
      </SectionCard>

      {id !== null && <SessionComparison key={id} id={id} />}
      <RunHistory />
    </>
  );
}
