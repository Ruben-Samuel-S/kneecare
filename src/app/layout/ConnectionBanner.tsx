import { AlertOctagon, RefreshCw } from 'lucide-react';
import { useState } from 'react';
import { Button } from '@/components/ui/button';
import { useConnection } from '@/store/connection';
import { disconnectLive, reconnectLive } from '@/store/liveActions';
import { useSession } from '@/store/session';

/**
 * Shown on every page while the Bluetooth link is down (CLAUDE.md: banner + auto-reconnect,
 * recording continues). 'reconnecting' = automatic tries running; 'lost' = they failed.
 */
export function ConnectionBanner() {
  const status = useConnection((s) => s.status);
  const lastError = useConnection((s) => s.lastError);
  const recording = useSession((s) => s.recording !== 'idle');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  if (status !== 'reconnecting' && status !== 'lost') return null;

  const retry = async () => {
    setBusy(true);
    setError(null);
    try {
      await reconnectLive();
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
    } finally {
      setBusy(false);
    }
  };

  if (status === 'reconnecting') {
    return (
      <div
        role="status"
        className="flex items-center gap-3 border-b border-warning/40 bg-warning/15 px-4 py-2 text-sm md:px-8 print:hidden"
      >
        <RefreshCw
          className="size-4 shrink-0 animate-spin text-warning-ink motion-reduce:animate-none"
          aria-hidden="true"
        />
        <p className="font-medium text-warning-ink">
          Brace link lost. Reconnecting (3 tries)…
          {recording && ' The recording keeps running.'}
        </p>
      </div>
    );
  }

  return (
    <div
      role="alert"
      className="flex flex-wrap items-center gap-3 border-b border-danger/40 bg-danger/10 px-4 py-2 text-sm md:px-8 print:hidden"
    >
      <AlertOctagon className="size-4 shrink-0 text-danger-ink" aria-hidden="true" />
      <p className="flex-1 font-medium text-danger-ink">
        Brace disconnected. {error ?? lastError ?? 'Could not reconnect.'}
        {recording && ' The recording is still open: reconnect to carry on, or stop it.'}
      </p>
      <Button size="sm" onClick={() => void retry()} disabled={busy}>
        <RefreshCw aria-hidden="true" /> {busy ? 'Reconnecting…' : 'Reconnect'}
      </Button>
      <Button size="sm" variant="outline" onClick={() => void disconnectLive()} disabled={busy}>
        Disconnect
      </Button>
    </div>
  );
}
