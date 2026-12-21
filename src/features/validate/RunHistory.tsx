import { ClipboardCheck, Trash2 } from 'lucide-react';
import { Link } from 'react-router';
import { ConfirmDialog } from '@/components/ConfirmDialog';
import { EmptyState } from '@/components/EmptyState';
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
import { db, deleteValidationRun, listValidationRuns } from '@/data';
import { formatDateTime, formatNumber } from '@/lib/format';
import { useLiveQuery } from '@/lib/useLiveQuery';
import { offsetText } from './validateModel';

/** Every saved comparison, newest first. */
export function RunHistory() {
  const { data: runs } = useLiveQuery(() => listValidationRuns(db), []);
  if (!runs) return null;
  return (
    <SectionCard title="Saved validation runs" description="Newest first." flush>
      {runs.length === 0 ? (
        <EmptyState
          icon={ClipboardCheck}
          title="No saved runs yet"
          description="Compare a session with a reference, then save the result here."
        />
      ) : (
        <Table>
          <TableHeader>
            <TableRow>
              <TableHead className="pl-5">Saved</TableHead>
              <TableHead>Session</TableHead>
              <TableHead>Reference</TableHead>
              <TableHead className="text-right">Offset</TableHead>
              <TableHead className="text-right">MAE</TableHead>
              <TableHead className="text-right">RMSE</TableHead>
              <TableHead className="text-right">Max error</TableHead>
              <TableHead className="text-right">n</TableHead>
              <TableHead className="text-right">R²</TableHead>
              <TableHead className="pr-5">
                <span className="sr-only">Delete</span>
              </TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {runs.map((r) => (
              <TableRow key={r.id}>
                <TableCell className="pl-5">{formatDateTime(r.createdAt)}</TableCell>
                <TableCell>
                  <Link to={`/session/${r.sessionId}`} className="font-medium hover:underline">
                    {r.patientCode ?? 'No patient'}
                    {r.sessionStartedAt !== null && ` · ${formatDateTime(r.sessionStartedAt)}`}
                  </Link>
                </TableCell>
                <TableCell>{r.refSource === 'kinovea' ? 'Kinovea' : 'Goniometer'}</TableCell>
                <TableCell className="text-right tnum">{offsetText(r.offsetMs)}</TableCell>
                <TableCell className="text-right tnum font-semibold">
                  {formatNumber(r.mae, 1)}°
                </TableCell>
                <TableCell className="text-right tnum">{formatNumber(r.rmse, 1)}°</TableCell>
                <TableCell className="text-right tnum">{formatNumber(r.maxErr, 1)}°</TableCell>
                <TableCell className="text-right tnum">{formatNumber(r.n)}</TableCell>
                <TableCell className="text-right tnum">{formatNumber(r.r2, 3)}</TableCell>
                <TableCell className="pr-5 text-right">
                  <ConfirmDialog
                    trigger={
                      <Button
                        variant="ghost"
                        size="icon-sm"
                        aria-label={`Delete run from ${formatDateTime(r.createdAt)}`}
                      >
                        <Trash2 aria-hidden="true" />
                      </Button>
                    }
                    title="Delete this validation run?"
                    description="The saved numbers are removed from this device. The session itself stays. It cannot be undone."
                    confirmLabel="Delete run"
                    destructive
                    onConfirm={() => deleteValidationRun(db, r.id)}
                  />
                </TableCell>
              </TableRow>
            ))}
          </TableBody>
        </Table>
      )}
    </SectionCard>
  );
}
