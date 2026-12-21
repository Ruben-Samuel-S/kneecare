import { Check, Pencil, Plus, Search, Trash2, UserCheck, UserPlus, Users } from 'lucide-react';
import { useState } from 'react';
import { Link } from 'react-router';
import { ConfirmDialog } from '@/components/ConfirmDialog';
import { EmptyState } from '@/components/EmptyState';
import { Loading, LoadError } from '@/components/LoadState';
import { PageHeader } from '@/components/PageHeader';
import { SectionCard } from '@/components/SectionCard';
import { StatusBadge } from '@/components/StatusBadge';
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
import { CUE_MODE } from '@/core/protocol';
import { db, deletePatient, listPatients, type PatientRecord } from '@/data';
import { CUE_LABEL, formatDateTime, sideLabel } from '@/lib/format';
import { useLiveQuery } from '@/lib/useLiveQuery';
import { cn } from '@/lib/utils';
import { selectPatient } from '@/store/liveActions';
import { useSession } from '@/store/session';
import { PatientDialog } from './PatientDialog';

async function loadPatients() {
  const [patients, patientIds] = await Promise.all([
    listPatients(db),
    db.sessions.orderBy('patientId').keys(),
  ]);
  const counts = new Map<number, number>();
  for (const id of patientIds as number[]) counts.set(id, (counts.get(id) ?? 0) + 1);
  return { patients, counts };
}

/** Patients (plan 3.2): list, search, create/edit with targets, select for the session. */
export function PatientsPage() {
  const { data, error } = useLiveQuery(loadPatients, []);
  const active = useSession((s) => s.patient);
  const recording = useSession((s) => s.recording);
  const [query, setQuery] = useState('');
  const [editing, setEditing] = useState<PatientRecord | null>(null);
  const [dialogOpen, setDialogOpen] = useState(false);
  const [message, setMessage] = useState<string | null>(null);

  const patients = data?.patients;
  const q = query.trim().toLowerCase();
  const shown = (patients ?? []).filter(
    (p) => !q || p.code.toLowerCase().includes(q) || p.notes.toLowerCase().includes(q),
  );
  const locked = recording !== 'idle';

  const choose = async (p: PatientRecord | null) => {
    const sent = await selectPatient(p);
    setMessage(
      p
        ? `${p.code} selected. ${sent ? 'Targets sent to the brace.' : 'Targets go to the brace when it connects.'}`
        : 'No patient selected. Default targets in use.',
    );
  };

  const openDialog = (p: PatientRecord | null) => {
    setEditing(p);
    setDialogOpen(true);
  };

  const onSaved = (p: PatientRecord, isNew: boolean) => {
    // Edited targets of the active patient take effect at once.
    if (!isNew && active?.id === p.id) {
      void choose(p);
      setMessage(`${p.code} saved. Updated targets are in use.`);
    } else {
      setMessage(isNew ? `${p.code} added.` : `${p.code} saved.`);
    }
  };

  const remove = async (p: PatientRecord) => {
    await deletePatient(db, p.id);
    if (useSession.getState().patient?.id === p.id) await selectPatient(null);
    setMessage(`${p.code} and their sessions were deleted.`);
  };

  return (
    <>
      <PageHeader
        title="Patients"
        description="Patients are stored by code (for example P-001), never by name. Each has an affected side and therapist-set targets that are sent to the brace."
        actions={
          <Button onClick={() => openDialog(null)}>
            <Plus aria-hidden="true" /> New patient
          </Button>
        }
      />

      <div role="status" aria-live="polite" className="empty:hidden">
        {message && <StatusBadge tone="success">{message}</StatusBadge>}
      </div>

      <SectionCard
        title="All patients"
        description={
          active
            ? `Active patient: ${active.code}. Sessions you record are saved under this code.`
            : 'Select a patient before recording so the session is saved under their code.'
        }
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
          error ? (
            <LoadError error={error} className="mx-5 mb-5" />
          ) : (
            <Loading className="px-5 pb-5" />
          )
        ) : patients.length === 0 ? (
          <EmptyState
            icon={UserPlus}
            title="No patients yet"
            description="Add a patient to save their targets (minimum peak swing flexion, hyperextension limit, cue mode) and track progress across sessions."
          >
            <Button onClick={() => openDialog(null)}>
              <Plus aria-hidden="true" /> New patient
            </Button>
          </EmptyState>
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
                <TableHead className="text-right">Hyperext. limit</TableHead>
                <TableHead>Cue</TableHead>
                <TableHead className="text-right">Sessions</TableHead>
                <TableHead>Added</TableHead>
                <TableHead className="pr-5 text-right">
                  <span className="sr-only">Actions</span>
                </TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {shown.map((p) => {
                const isActive = active?.id === p.id;
                return (
                  <TableRow
                    key={p.id}
                    className={cn(isActive && 'bg-accent/8')}
                    aria-current={isActive ? 'true' : undefined}
                  >
                    <TableCell className="pl-5 font-semibold">
                      <Link
                        to={`/progress/${p.id}`}
                        className="hover:underline"
                        title={`Progress of ${p.code}`}
                      >
                        {p.code}
                      </Link>
                      {p.notes && (
                        <p className="max-w-56 truncate text-xs font-normal text-muted-foreground">
                          {p.notes}
                        </p>
                      )}
                    </TableCell>
                    <TableCell>{sideLabel(p.side)}</TableCell>
                    <TableCell className="text-right tnum">≥ {p.targets.swingMinDeg}°</TableCell>
                    <TableCell className="text-right tnum">{p.targets.hyperLimitDeg}°</TableCell>
                    <TableCell>
                      {CUE_LABEL[p.targets.cueMode]}
                      {p.targets.cueMode !== CUE_MODE.OFF && ` · ${p.targets.intensity}`}
                    </TableCell>
                    <TableCell className="text-right tnum">{data?.counts.get(p.id) ?? 0}</TableCell>
                    <TableCell>{formatDateTime(p.createdAt)}</TableCell>
                    <TableCell className="pr-5">
                      <div className="flex items-center justify-end gap-1">
                        {isActive ? (
                          <Button
                            variant="secondary"
                            size="sm"
                            onClick={() => void choose(null)}
                            disabled={locked}
                            aria-label={`Deselect ${p.code}`}
                          >
                            <Check aria-hidden="true" /> Selected
                          </Button>
                        ) : (
                          <Button
                            variant="outline"
                            size="sm"
                            onClick={() => void choose(p)}
                            disabled={locked}
                            aria-label={`Select ${p.code}`}
                            title={locked ? 'Stop the recording to change patient' : undefined}
                          >
                            <UserCheck aria-hidden="true" /> Select
                          </Button>
                        )}
                        <Button
                          variant="ghost"
                          size="icon-sm"
                          onClick={() => openDialog(p)}
                          aria-label={`Edit ${p.code}`}
                        >
                          <Pencil aria-hidden="true" />
                        </Button>
                        <ConfirmDialog
                          trigger={
                            <Button
                              variant="ghost"
                              size="icon-sm"
                              disabled={locked && isActive}
                              aria-label={`Delete ${p.code}`}
                            >
                              <Trash2 aria-hidden="true" />
                            </Button>
                          }
                          title={`Delete ${p.code}?`}
                          description={`This removes ${p.code} and all ${data?.counts.get(p.id) ?? 0} of their sessions from this device. It cannot be undone.`}
                          confirmLabel="Delete patient"
                          destructive
                          onConfirm={() => remove(p)}
                        />
                      </div>
                    </TableCell>
                  </TableRow>
                );
              })}
            </TableBody>
          </Table>
        )}
      </SectionCard>

      <PatientDialog
        open={dialogOpen}
        onOpenChange={setDialogOpen}
        patient={editing}
        onSaved={onSaved}
      />
    </>
  );
}
