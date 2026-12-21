import { AlertTriangle, TrendingDown, X } from 'lucide-react';
import { useEffect } from 'react';
import { faultMessage } from '@/core/analysis';
import { cn } from '@/lib/utils';
import { useLive, type FaultAlert } from '@/store/live';

/** How long a fault toast stays (ms). */
export const ALERT_MS = 5000;

function Toast({ alert }: { alert: FaultAlert }) {
  const dismiss = useLive((s) => s.dismissAlert);
  const stiff = alert.fault.type === 'stiff-knee';
  const Icon = stiff ? TrendingDown : AlertTriangle;

  useEffect(() => {
    const id = window.setTimeout(() => dismiss(alert.id), ALERT_MS);
    return () => window.clearTimeout(id);
  }, [alert.id, dismiss]);

  return (
    <li
      className={cn(
        'flex w-80 items-start gap-3 rounded-card border bg-card p-3 shadow-soft',
        'animate-in fade-in-0 slide-in-from-right-4 motion-reduce:animate-none',
        stiff ? 'border-l-4 border-l-danger' : 'border-l-4 border-l-warning',
      )}
    >
      <Icon
        className={cn('mt-0.5 size-5 shrink-0', stiff ? 'text-danger-ink' : 'text-warning-ink')}
        aria-hidden="true"
      />
      <p className="flex-1 text-sm font-medium">{faultMessage(alert.fault)}</p>
      <button
        type="button"
        onClick={() => dismiss(alert.id)}
        className="grid size-6 shrink-0 place-items-center rounded-sm text-muted-foreground hover:text-foreground"
        aria-label="Dismiss alert"
      >
        <X className="size-4" aria-hidden="true" />
      </button>
    </li>
  );
}

/** Fault toasts with the actual values (plan 3.4), announced politely to screen readers. */
export function AlertStack() {
  const alerts = useLive((s) => s.alerts);
  return (
    <ol
      aria-live="polite"
      aria-label="Gait alerts"
      className="pointer-events-none fixed right-4 bottom-4 z-40 flex flex-col gap-2 [&>li]:pointer-events-auto"
    >
      {alerts.map((a) => (
        <Toast key={a.id} alert={a} />
      ))}
    </ol>
  );
}
