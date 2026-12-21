import { Upload } from 'lucide-react';
import { useId, useRef } from 'react';
import { StatusBadge } from '@/components/StatusBadge';
import { Button } from '@/components/ui/button';
import { Label } from '@/components/ui/label';
import { NativeSelect } from '@/components/ui/native-select';
import type { AngleConvention, ReferenceCsvResult, TimeUnit } from '@/core/analysis';
import { formatNumber } from '@/lib/format';

const UNIT_TEXT = { s: 'seconds', ms: 'milliseconds', timecode: 'time codes' } as const;

export interface KinoveaImportProps {
  fileName: string | null;
  csv: ReferenceCsvResult | null;
  unit: TimeUnit | 'auto';
  convention: AngleConvention;
  /** The convention was detected, not chosen. */
  conventionDetected: boolean;
  onFile: (file: File) => void;
  onUnit: (unit: TimeUnit | 'auto') => void;
  onConvention: (convention: AngleConvention) => void;
}

/** Kinovea file picker, what was read from the file, and how to read its angles and times. */
export function KinoveaImport({
  fileName,
  csv,
  unit,
  convention,
  conventionDetected,
  onFile,
  onUnit,
  onConvention,
}: KinoveaImportProps) {
  const uid = useId();
  const input = useRef<HTMLInputElement>(null);
  return (
    <div className="flex flex-col gap-4">
      <p className="text-sm text-muted-foreground">
        In Kinovea, track the knee angle on the side-view video and export it as a CSV or text file
        with a time and an angle column. Comma, semicolon and tab files all work.
      </p>
      <div className="flex flex-wrap items-center gap-3">
        <Button variant={fileName ? 'outline' : 'default'} onClick={() => input.current?.click()}>
          <Upload aria-hidden="true" /> {fileName ? 'Choose another file' : 'Import CSV'}
        </Button>
        <input
          ref={input}
          type="file"
          accept=".csv,.txt,text/csv,text/plain"
          className="sr-only"
          tabIndex={-1}
          aria-label="Reference CSV file"
          onChange={(e) => {
            const f = e.target.files?.[0];
            if (f) onFile(f);
            e.target.value = ''; // the same file can be picked again after editing it
          }}
        />
        {csv?.ok && (
          <StatusBadge tone="success">
            {fileName}: {formatNumber(csv.points.length)} points, times in {UNIT_TEXT[csv.unit]}
            {csv.guessed ? ' (guessed)' : ''}
          </StatusBadge>
        )}
      </div>
      {csv && !csv.ok && (
        <p role="alert" className="text-sm font-medium text-danger-ink">
          {fileName}: {csv.error}
        </p>
      )}
      {csv?.ok && (
        <>
          {csv.warnings.map((w) => (
            <p key={w} className="text-sm text-warning-ink">
              {w}
            </p>
          ))}
          <div className="grid gap-4 sm:grid-cols-2">
            <div className="flex flex-col gap-1.5">
              <Label htmlFor={`${uid}-conv`}>Angle in the file</Label>
              <NativeSelect
                id={`${uid}-conv`}
                value={convention}
                onChange={(e) => onConvention(e.target.value as AngleConvention)}
              >
                <option value="flexion">Flexion: straight leg = 0°</option>
                <option value="included">Inside angle: straight leg = 180°</option>
              </NativeSelect>
              <p className="text-xs text-muted-foreground">
                {convention === 'included'
                  ? 'Converted to flexion (180° − angle) to match the brace.'
                  : 'Used as it is.'}
                {conventionDetected && ' Detected from the values; change it if wrong.'}
              </p>
            </div>
            <div className="flex flex-col gap-1.5">
              <Label htmlFor={`${uid}-unit`}>Time in the file</Label>
              <NativeSelect
                id={`${uid}-unit`}
                value={unit}
                disabled={csv.unit === 'timecode'}
                onChange={(e) => onUnit(e.target.value as TimeUnit | 'auto')}
              >
                <option value="auto">Detect from the file</option>
                <option value="s">Seconds</option>
                <option value="ms">Milliseconds</option>
              </NativeSelect>
            </div>
          </div>
        </>
      )}
    </div>
  );
}
