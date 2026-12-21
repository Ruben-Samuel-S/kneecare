import { Flag, Plus, Trash2 } from 'lucide-react';
import { useId } from 'react';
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
import type { ManualRow, ManualRowErrors } from '@/core/analysis';
import { EMPTY_ROW } from './validateModel';

export interface GoniometerTableProps {
  rows: readonly ManualRow[];
  errors: readonly (ManualRowErrors | null)[];
  onChange: (rows: ManualRow[]) => void;
  /** Moments marked with "Mark event" while recording (s from the start). */
  markers: readonly number[];
}

/** Editable table of goniometer readings: time from the start of the recording, and angle. */
export function GoniometerTable({ rows, errors, onChange, markers }: GoniometerTableProps) {
  const uid = useId();
  const set = (i: number, patch: Partial<ManualRow>) =>
    onChange(rows.map((r, k) => (k === i ? { ...r, ...patch } : r)));

  const addMarkers = () => {
    const have = new Set(rows.map((r) => Number(r.time.replace(',', '.'))));
    const fresh = markers
      .map((m) => m.toFixed(2))
      .filter((m) => !have.has(Number(m)))
      .map((time) => ({ time, angle: '' }));
    onChange([...rows.filter((r) => r.time.trim() || r.angle.trim()), ...fresh]);
  };

  const cell = (i: number, key: keyof ManualRow, label: string) => {
    const error = errors[i]?.[key];
    const id = `${uid}-${i}-${key}`;
    return (
      <>
        <Input
          value={rows[i]![key]}
          onChange={(e) => set(i, { [key]: e.target.value })}
          inputMode="decimal"
          autoComplete="off"
          aria-label={`${label}, reading ${i + 1}`}
          aria-invalid={!!error}
          aria-describedby={error ? id : undefined}
          className="max-w-32 tnum"
        />
        {error && (
          <p id={id} className="mt-1 text-xs font-medium text-danger-ink">
            {error}
          </p>
        )}
      </>
    );
  };

  return (
    <div className="flex flex-col gap-3">
      <p className="text-sm text-muted-foreground">
        Type the time from the start of the recording and the knee flexion you read (straight leg =
        0°). Hold the knee still for each reading. Pressing <strong>Mark event</strong> on the live
        screen at each reading saves its time for you.
      </p>
      <div className="max-h-96 overflow-y-auto rounded-input border">
        <Table>
          <TableHeader>
            <TableRow>
              <TableHead className="w-10 pl-4">#</TableHead>
              <TableHead>Time (s)</TableHead>
              <TableHead>Angle (°)</TableHead>
              <TableHead className="w-12 pr-4">
                <span className="sr-only">Remove</span>
              </TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {rows.map((_, i) => (
              <TableRow key={i}>
                <TableCell className="pt-4 pl-4 align-top tnum text-muted-foreground">
                  {i + 1}
                </TableCell>
                <TableCell className="align-top">{cell(i, 'time', 'Time in seconds')}</TableCell>
                <TableCell className="align-top">{cell(i, 'angle', 'Angle in degrees')}</TableCell>
                <TableCell className="pr-4 align-top">
                  <Button
                    variant="ghost"
                    size="icon-sm"
                    onClick={() => {
                      const next = rows.filter((__, k) => k !== i);
                      onChange(next.length ? next : [EMPTY_ROW]);
                    }}
                    aria-label={`Remove reading ${i + 1}`}
                  >
                    <Trash2 aria-hidden="true" />
                  </Button>
                </TableCell>
              </TableRow>
            ))}
          </TableBody>
        </Table>
      </div>
      <div className="flex flex-wrap gap-2">
        <Button variant="outline" size="sm" onClick={() => onChange([...rows, EMPTY_ROW])}>
          <Plus aria-hidden="true" /> Add reading
        </Button>
        {markers.length > 0 && (
          <Button variant="outline" size="sm" onClick={addMarkers}>
            <Flag aria-hidden="true" />
            {markers.length === 1 ? 'Use 1 marked event' : `Use ${markers.length} marked events`}
          </Button>
        )}
      </div>
    </div>
  );
}
