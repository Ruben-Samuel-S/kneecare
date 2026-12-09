import { FileSearch, FileText } from 'lucide-react';
import { Link, useParams } from 'react-router';
import { BuildNote } from '@/components/BuildNote';
import { EmptyState } from '@/components/EmptyState';
import { PageHeader } from '@/components/PageHeader';
import { SectionCard } from '@/components/SectionCard';
import { Button } from '@/components/ui/button';
import { db } from '@/data';
import { formatDateTime } from '@/lib/format';
import { useLiveQuery } from '@/lib/useLiveQuery';

/** Session report (plan 3.5). Charts, fault table and exports arrive in Prompt 6. */
export function ReportPage() {
  const { id } = useParams();
  const sessionId = Number(id);
  const valid = Number.isInteger(sessionId) && sessionId > 0;
  const { data: session } = useLiveQuery(
    async () => (valid ? ((await db.sessions.get(sessionId)) ?? null) : null),
    [sessionId, valid],
  );

  if (session === undefined) return <p className="text-sm text-muted-foreground">Loading…</p>;

  if (session === null) {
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

  return (
    <>
      <PageHeader
        title="Session report"
        description={`${formatDateTime(session.startedAt)} · ${session.source === 'demo' ? 'Demo mode' : session.source === 'replay' ? 'Replay' : `Firmware ${session.fw ?? '—'}`}`}
      />
      <SectionCard>
        <EmptyState
          icon={FileText}
          title="Report coming next"
          description="KPI cards, the gait-cycle curve, per-stride trend, fault table and PDF/CSV export."
        >
          <BuildNote>Arrives in Prompt 6</BuildNote>
        </EmptyState>
      </SectionCard>
    </>
  );
}
