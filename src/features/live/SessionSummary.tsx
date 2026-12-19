import { AlertTriangle, RotateCcw, X } from 'lucide-react';
import { useState } from 'react';
import { useNavigate } from 'react-router';
import { SectionCard } from '@/components/SectionCard';
import { StatusBadge } from '@/components/StatusBadge';
import { Button } from '@/components/ui/button';
import { formatElapsed, formatNumber } from '@/lib/format';
import { useLive } from '@/store/live';
import { liveHub } from '@/store/liveHub';

/**
 * Shown after Stop only when the session did not reach its report: nothing was recorded, or
 * saving to this device failed (with a retry, so the recording is not lost).
 */
export function SessionSummary() {
  const result = useLive((s) => s.lastResult);
  const clear = useLive((s) => s.setResult);
  const navigate = useNavigate();
  const [busy, setBusy] = useState(false);
  if (!result || result.sessionId !== null) return null;

  const { summary } = result.analysis;
  const empty = result.recording.sampleCount === 0;

  const retry = async () => {
    setBusy(true);
    try {
      const r = await liveHub.retrySave();
      if (r?.sessionId) void navigate(`/session/${r.sessionId}`);
    } finally {
      setBusy(false);
    }
  };

  return (
    <SectionCard
      title={empty ? 'Nothing recorded' : 'Session not saved'}
      description={
        empty
          ? 'No samples arrived while recording, so there is nothing to save.'
          : `${formatElapsed(result.recording.spanMs)} recorded · ${formatNumber(summary.strideCount)} strides. It is still in memory: save it before closing this tab.`
      }
      actions={
        <>
          {!empty && (
            <StatusBadge tone="danger" icon={AlertTriangle}>
              Not saved
            </StatusBadge>
          )}
          <Button
            variant="ghost"
            size="icon-sm"
            onClick={() => clear(null)}
            aria-label="Close summary"
          >
            <X aria-hidden="true" />
          </Button>
        </>
      }
    >
      {!empty && (
        <div className="flex flex-wrap items-center gap-3">
          <p role="alert" className="text-sm font-medium text-danger-ink">
            {result.saveError}
          </p>
          <Button onClick={retry} disabled={busy}>
            <RotateCcw aria-hidden="true" /> {busy ? 'Saving…' : 'Try saving again'}
          </Button>
        </div>
      )}
    </SectionCard>
  );
}
