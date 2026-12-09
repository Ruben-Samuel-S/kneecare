import type { LucideIcon } from 'lucide-react';
import {
  Crosshair,
  FileUp,
  ListChecks,
  Ruler,
  Sigma,
  SlidersHorizontal,
  Target,
  TrendingUp,
} from 'lucide-react';
import { Link } from 'react-router';
import { BuildNote } from '@/components/BuildNote';
import { EmptyState } from '@/components/EmptyState';
import { KpiCard } from '@/components/KpiCard';
import { PageHeader } from '@/components/PageHeader';
import { SectionCard } from '@/components/SectionCard';
import { Button } from '@/components/ui/button';
import { db } from '@/data';
import { useLiveQuery } from '@/lib/useLiveQuery';

const STEPS: readonly { title: string; text: string; icon: LucideIcon }[] = [
  { title: 'Choose a session', text: 'A recorded walk from this device.', icon: ListChecks },
  {
    title: 'Import reference',
    text: 'Kinovea CSV (time, angle) or goniometer readings typed in.',
    icon: FileUp,
  },
  {
    title: 'Align and compare',
    text: 'Auto-align by cross-correlation, fine-tune the offset, read the errors.',
    icon: SlidersHorizontal,
  },
];

/** Validation tool (plan 3.7): brace vs video/goniometer. Working tool arrives in Prompt 7. */
export function ValidatePage() {
  const { data: sessionCount } = useLiveQuery(() => db.sessions.count(), []);

  return (
    <>
      <PageHeader
        title="Validation"
        description="Check the brace's knee angle against a reference: video analysis (Kinovea) or a goniometer."
      />
      <BuildNote className="self-start">Importing and comparing arrives in Prompt 7</BuildNote>

      <ol className="grid gap-4 md:grid-cols-3" aria-label="Validation steps">
        {STEPS.map((s, i) => {
          const Icon = s.icon;
          return (
            <li key={s.title} className="flex gap-3 rounded-card border bg-card p-5 shadow-soft">
              <span className="grid size-9 shrink-0 place-items-center rounded-full bg-muted text-sm font-bold text-muted-foreground">
                {i + 1}
              </span>
              <div>
                <h2 className="flex items-center gap-2 font-semibold">
                  <Icon className="size-4 text-muted-foreground" aria-hidden="true" />
                  {s.title}
                </h2>
                <p className="mt-1 text-sm text-muted-foreground">{s.text}</p>
              </div>
            </li>
          );
        })}
      </ol>

      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-5">
        <KpiCard label="MAE" value={null} unit="°" icon={Target} hint="Mean absolute error" />
        <KpiCard
          label="RMSE"
          value={null}
          unit="°"
          icon={Sigma}
          tone="accent"
          hint="Root mean square error"
        />
        <KpiCard label="Max error" value={null} unit="°" icon={Ruler} tone="warning" />
        <KpiCard label="Points (n)" value={null} icon={Crosshair} tone="success" />
        <KpiCard
          label="R²"
          value={null}
          icon={TrendingUp}
          hint="Squared correlation, brace vs reference"
        />
      </div>

      <SectionCard title="Brace vs reference">
        {sessionCount === 0 ? (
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
          <EmptyState
            icon={TrendingUp}
            title="Choose a session to start"
            description="The scatter plot (brace vs reference) and error-over-time chart appear here."
          />
        )}
      </SectionCard>
    </>
  );
}
