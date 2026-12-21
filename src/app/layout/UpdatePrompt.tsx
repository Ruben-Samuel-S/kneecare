import { CloudDownload, WifiOff, X } from 'lucide-react';
import { useRegisterSW } from 'virtual:pwa-register/react';
import { Button } from '@/components/ui/button';
import { useSession } from '@/store/session';

/**
 * Service worker messages: "works offline" once after the first visit, and "new version".
 * An update waits for a click: swapping files under an open page could break a session.
 */
export function UpdatePrompt() {
  const recording = useSession((s) => s.recording !== 'idle');
  const {
    needRefresh: [needRefresh, setNeedRefresh],
    offlineReady: [offlineReady, setOfflineReady],
    updateServiceWorker,
  } = useRegisterSW();

  const close = () => {
    setNeedRefresh(false);
    setOfflineReady(false);
  };
  const Icon = needRefresh ? CloudDownload : WifiOff;

  return (
    <div role="status" className="fixed bottom-4 left-4 z-40 empty:hidden lg:left-68 print:hidden">
      {(needRefresh || offlineReady) && (
        <div className="flex max-w-80 items-start gap-3 rounded-card border bg-card p-3 text-sm shadow-soft">
          <Icon className="mt-0.5 size-5 shrink-0 text-info-ink" aria-hidden="true" />
          <div className="flex flex-1 flex-col items-start gap-2">
            <p className="font-medium">
              {needRefresh
                ? `A new version is ready.${recording ? ' Stop the recording to update.' : ''}`
                : 'KNEECARE now works offline on this device.'}
            </p>
            {needRefresh && (
              <Button size="sm" disabled={recording} onClick={() => void updateServiceWorker(true)}>
                Update now
              </Button>
            )}
          </div>
          <Button variant="ghost" size="icon-xs" onClick={close} aria-label="Close message">
            <X aria-hidden="true" />
          </Button>
        </div>
      )}
    </div>
  );
}
