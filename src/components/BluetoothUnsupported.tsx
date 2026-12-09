import { BluetoothOff, PlayCircle } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { cn } from '@/lib/utils';

export interface BluetoothUnsupportedProps {
  onDemo?: () => void;
  className?: string;
}

/** Shown where the brace would connect when navigator.bluetooth is missing. Demo still works. */
export function BluetoothUnsupported({ onDemo, className }: BluetoothUnsupportedProps) {
  return (
    <div
      role="note"
      aria-labelledby="bt-unsupported-title"
      className={cn(
        'flex items-start gap-3 rounded-input border border-warning/40 bg-warning/10 p-4',
        className,
      )}
    >
      <BluetoothOff className="mt-0.5 size-5 shrink-0 text-warning-ink" aria-hidden="true" />
      <div className="min-w-0 flex-1 text-sm">
        <p id="bt-unsupported-title" className="font-semibold">
          Bluetooth isn&apos;t available in this browser
        </p>
        <p className="mt-1 text-muted-foreground">
          To connect the brace, open KNEECARE in Chrome or Edge on a computer or Android phone. Demo
          mode works in any browser.
        </p>
        {onDemo && (
          <Button size="sm" variant="outline" className="mt-3" onClick={onDemo}>
            <PlayCircle aria-hidden="true" /> Try demo mode
          </Button>
        )}
      </div>
    </div>
  );
}
