import { AlertTriangle } from 'lucide-react';
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '@/components/ui/table';
import type { FaultEvent } from '@/core/analysis';
import { formatElapsed } from '@/lib/format';
import { FAULT_LABEL, faultValueText } from './reportModel';

/** Every fault in the session: time from the start, type, value against its limit. */
export function FaultTable({ faults, t0 }: { faults: readonly FaultEvent[]; t0: number }) {
  if (faults.length === 0) {
    return <p className="px-5 pb-5 text-sm text-muted-foreground">No faults in this session.</p>;
  }
  return (
    <Table>
      <TableHeader>
        <TableRow>
          <TableHead className="pl-5">Time</TableHead>
          <TableHead>Fault</TableHead>
          <TableHead>Value</TableHead>
          <TableHead className="pr-5 text-right">Stride</TableHead>
        </TableRow>
      </TableHeader>
      <TableBody>
        {faults.map((f, i) => (
          <TableRow key={`${f.t}-${f.type}-${i}`}>
            <TableCell className="pl-5 tnum">{formatElapsed(f.t - t0)}</TableCell>
            <TableCell>
              <span className="inline-flex items-center gap-1.5">
                <AlertTriangle
                  className={
                    f.type === 'stiff-knee' ? 'size-4 text-danger-ink' : 'size-4 text-warning-ink'
                  }
                  aria-hidden="true"
                />
                {FAULT_LABEL[f.type]}
              </span>
            </TableCell>
            <TableCell className="tnum">{faultValueText(f)}</TableCell>
            <TableCell className="pr-5 text-right tnum">
              {f.strideIdx === null ? '—' : f.strideIdx + 1}
            </TableCell>
          </TableRow>
        ))}
      </TableBody>
    </Table>
  );
}
