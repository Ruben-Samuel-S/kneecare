import { DatabaseZap, Loader2, RotateCw } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { cn } from '@/lib/utils';

/** "Loading…" for a page or a card, announced to screen readers. */
export function Loading({ label = 'Loading…', className }: { label?: string; className?: string }) {
  return (
    <p
      role="status"
      className={cn('flex items-center gap-2 text-sm text-muted-foreground', className)}
    >
      <Loader2 className="size-4 animate-spin" aria-hidden="true" /> {label}
    </p>
  );
}

/**
 * Reading from this browser's database failed (blocked in some private windows, disk full,
 * damaged profile). Without this a page would say "Loading…" for ever.
 */
export function LoadError({ error, className }: { error: unknown; className?: string }) {
  const detail = error instanceof Error ? error.message : String(error);
  return (
    <div
      role="alert"
      className={cn(
        'flex flex-col items-start gap-3 rounded-card border border-danger/40 bg-danger/10 p-4 text-sm',
        className,
      )}
    >
      <p className="flex items-start gap-2 font-medium text-danger-ink">
        <DatabaseZap className="mt-0.5 size-4 shrink-0" aria-hidden="true" />
        Could not read the data stored in this browser.
      </p>
      <p className="text-muted-foreground">
        A private window, full disk or blocked site data can cause this. Live sessions still work,
        but cannot be saved. Details: <span className="break-words">{detail}</span>
      </p>
      <Button variant="outline" size="sm" onClick={() => window.location.reload()}>
        <RotateCw aria-hidden="true" /> Reload page
      </Button>
    </div>
  );
}
