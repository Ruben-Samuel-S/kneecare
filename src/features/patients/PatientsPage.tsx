import { Plus, Search, UserPlus, Users } from 'lucide-react';
import { useState } from 'react';
import { Link } from 'react-router';
import { BuildNote } from '@/components/BuildNote';
import { EmptyState } from '@/components/EmptyState';
import { PageHeader } from '@/components/PageHeader';
import { SectionCard } from '@/components/SectionCard';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '@/components/ui/table';
import { CUE_MODE, type CueMode } from '@/core/protocol';
import { db, listPatients } from '@/data';
import { formatDateTime, sideLabel } from '@/lib/format';
import { useLiveQuery } from '@/lib/useLiveQuery';

const CUE_LABEL: Record<CueMode, string> = { 0: 'Off', 1: 'Vibration', 2: 'Audio', 3: 'Both' };

/** Patients (plan 3.2): list + search. Create/edit dialog with targets arrives in Prompt 6. */
export function PatientsPage() {
  const { data: patients } = useLiveQuery(() => listPatients(db), []);
  const [query, setQuery] = useState('');
  const q = query.trim().toLowerCase();
  const shown = (patients ?? []).filter(
    (p) => !q || p.code.toLowerCase().includes(q) || p.notes.toLowerCase().includes(q),
  );

  return (
    <>
      <PageHeader
        title="Patients"
        description="Patients are stored by code (for example P-001), never by name. Each has an affected side and therapist-set targets that are sent to the brace."
        actions={
          <Button disabled>
            <Plus aria-hidden="true" /> New patient
          </Button>
        }
      />
      <BuildNote className="self-start">
        Creating and editing patients arrives in Prompt 6
      </BuildNote>

      <SectionCard
        title="All patients"
        actions={
          <div className="relative">
            <Search
              className="pointer-events-none absolute top-1/2 left-2.5 size-4 -translate-y-1/2 text-muted-foreground"
              aria-hidden="true"
            />
            <Input
              type="search"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Search code or notes"
              aria-label="Search patients"
              className="w-56 pl-8"
            />
          </div>
        }
        flush
      >
        {patients === undefined ? (
          <p className="px-5 pb-5 text-sm text-muted-foreground">Loading…</p>
        ) : patients.length === 0 ? (
          <EmptyState
            icon={UserPlus}
            title="No patients yet"
            description="Add a patient to save their targets (minimum peak swing flexion, hyperextension limit, cue mode) and track progress across sessions."
          />
        ) : shown.length === 0 ? (
          <EmptyState
            icon={Users}
            title="No matches"
            description={`No patient code or note contains “${query}”.`}
          >
            <Button variant="outline" onClick={() => setQuery('')}>
              Clear search
            </Button>
          </EmptyState>
        ) : (
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead className="pl-5">Code</TableHead>
                <TableHead>Affected side</TableHead>
                <TableHead className="text-right">Swing target</TableHead>
                <TableHead className="text-right">Hyperextension limit</TableHead>
                <TableHead>Cue</TableHead>
                <TableHead className="pr-5">Added</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {shown.map((p) => (
                <TableRow key={p.id}>
                  <TableCell className="pl-5 font-semibold">
                    <Link to={`/progress/${p.id}`} className="hover:underline">
                      {p.code}
                    </Link>
                  </TableCell>
                  <TableCell>{sideLabel(p.side)}</TableCell>
                  <TableCell className="text-right tnum">≥ {p.targets.swingMinDeg}°</TableCell>
                  <TableCell className="text-right tnum">{p.targets.hyperLimitDeg}°</TableCell>
                  <TableCell>
                    {CUE_LABEL[p.targets.cueMode]}
                    {p.targets.cueMode !== CUE_MODE.OFF && ` · ${p.targets.intensity}`}
                  </TableCell>
                  <TableCell className="pr-5">{formatDateTime(p.createdAt)}</TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        )}
      </SectionCard>
    </>
  );
}
