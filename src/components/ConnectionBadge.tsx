import { Bluetooth, BluetoothOff, FlaskConical, Loader2, RefreshCw, History } from 'lucide-react';
import type { ConnectionInfo } from '@/store/connection';
import { StatusBadge } from './StatusBadge';

/** Connection state as icon + text (status bar, Home device card, Device page). */
export function ConnectionBadge({
  info,
  className,
}: {
  info: Pick<ConnectionInfo, 'status' | 'source'>;
  className?: string;
}) {
  switch (info.status) {
    case 'connecting':
      return (
        <StatusBadge tone="info" icon={Loader2} spin className={className}>
          Connecting…
        </StatusBadge>
      );
    case 'reconnecting':
      return (
        <StatusBadge tone="warning" icon={RefreshCw} spin className={className}>
          Reconnecting…
        </StatusBadge>
      );
    case 'lost':
      return (
        <StatusBadge tone="danger" icon={BluetoothOff} className={className}>
          Connection lost
        </StatusBadge>
      );
    case 'connected':
      if (info.source === 'demo')
        return (
          <StatusBadge tone="info" icon={FlaskConical} className={className}>
            Demo mode
          </StatusBadge>
        );
      if (info.source === 'replay')
        return (
          <StatusBadge tone="info" icon={History} className={className}>
            Replay
          </StatusBadge>
        );
      return (
        <StatusBadge tone="success" icon={Bluetooth} className={className}>
          Connected
        </StatusBadge>
      );
    default:
      return (
        <StatusBadge tone="neutral" icon={BluetoothOff} className={className}>
          Disconnected
        </StatusBadge>
      );
  }
}
