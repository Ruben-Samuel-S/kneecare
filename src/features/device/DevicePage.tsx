import {
  Bluetooth,
  CheckCircle2,
  Crosshair,
  PlayCircle,
  Send,
  Vibrate,
  Volume2,
  XCircle,
} from 'lucide-react';
import { useState } from 'react';
import { useShallow } from 'zustand/react/shallow';
import { BluetoothUnsupported } from '@/components/BluetoothUnsupported';
import { ConfirmDialog } from '@/components/ConfirmDialog';
import { ConnectionBadge } from '@/components/ConnectionBadge';
import { PageHeader } from '@/components/PageHeader';
import { SectionCard } from '@/components/SectionCard';
import { Button } from '@/components/ui/button';
import {
  CUE_TYPE,
  DEVICE_NAME_PREFIX,
  PROTOCOL_VERSION,
  type CueMode,
  type CueType,
} from '@/core/protocol';
import { isWebBluetoothSupported } from '@/lib/browser';
import { formatNumber } from '@/lib/format';
import { useConnection } from '@/store/connection';
import { liveHub } from '@/store/liveHub';
import { useSession } from '@/store/session';
import { RawValues } from './RawValues';

const CUE_MODE_LABEL: Record<CueMode, string> = {
  0: 'off',
  1: 'vibration',
  2: 'audio',
  3: 'vibration + audio',
};

const SOURCE_LABEL = { ble: 'Bluetooth', demo: 'Demo brace', replay: 'Replay' } as const;

interface Feedback {
  ok: boolean;
  text: string;
}

function Commands({ enabled }: { enabled: boolean }) {
  const targets = useSession((s) => s.targets);
  const [feedback, setFeedback] = useState<Feedback | null>(null);
  const [busy, setBusy] = useState(false);

  const run = async (label: string, action: () => Promise<void>) => {
    setBusy(true);
    try {
      await action();
      setFeedback({ ok: true, text: label });
    } catch (e) {
      setFeedback({ ok: false, text: e instanceof Error ? e.message : String(e) });
    } finally {
      setBusy(false);
    }
  };
  const cue = (type: CueType, name: string) =>
    void run(`Test ${name} cue sent`, () => liveHub.testCue(type));

  const disabled = !enabled || busy;
  return (
    <SectionCard title="Commands" description="Sent to the brace over the Control characteristic.">
      <div className="flex flex-col gap-5">
        <div>
          <h3 className="mb-2 text-sm font-semibold">Test cue</h3>
          <div className="flex flex-wrap gap-2">
            <Button
              variant="outline"
              disabled={disabled}
              onClick={() => cue(CUE_TYPE.VIBRATION, 'vibration')}
            >
              <Vibrate aria-hidden="true" /> Vibration
            </Button>
            <Button
              variant="outline"
              disabled={disabled}
              onClick={() => cue(CUE_TYPE.AUDIO, 'audio')}
            >
              <Volume2 aria-hidden="true" /> Audio
            </Button>
          </div>
        </div>

        <div>
          <h3 className="mb-1 text-sm font-semibold">Send targets</h3>
          <p className="mb-2 text-sm text-muted-foreground">
            Swing ≥ {targets.swingMinDeg}°, hyperextension limit {targets.hyperLimitDeg}°, cue{' '}
            {CUE_MODE_LABEL[targets.cueMode]}, intensity {targets.intensity}.
          </p>
          <Button
            variant="outline"
            disabled={disabled}
            onClick={() => void run('Targets sent', () => liveHub.resendTargets())}
          >
            <Send aria-hidden="true" /> Send targets
          </Button>
        </div>

        <div>
          <h3 className="mb-1 text-sm font-semibold">Re-zero</h3>
          <p className="mb-2 text-sm text-muted-foreground">
            Sets the standing zero. The patient stands straight and still for 3 s.
          </p>
          <ConfirmDialog
            trigger={
              <Button variant="outline" disabled={disabled}>
                <Crosshair aria-hidden="true" /> Re-zero
              </Button>
            }
            title="Re-zero the knee angle?"
            description="Ask the patient to stand straight and still. The brace averages the next 3 seconds and uses it as 0°."
            confirmLabel="Re-zero now"
            onConfirm={() =>
              run('Re-zero started: hold still for 3 s', () => liveHub.calibrateStanding())
            }
          />
        </div>

        {feedback && (
          <p
            role="status"
            className={
              feedback.ok
                ? 'flex items-center gap-2 text-sm font-medium text-success-ink'
                : 'flex items-center gap-2 text-sm font-medium text-danger-ink'
            }
          >
            {feedback.ok ? (
              <CheckCircle2 className="size-4" aria-hidden="true" />
            ) : (
              <XCircle className="size-4" aria-hidden="true" />
            )}
            {feedback.text}
          </p>
        )}
      </div>
    </SectionCard>
  );
}

/** Device & diagnostics (plan 3.8): link and data quality, raw values, brace commands. */
export function DevicePage() {
  const c = useConnection(
    useShallow((s) => ({
      status: s.status,
      source: s.source,
      deviceName: s.deviceName,
      firmware: s.firmware,
      battery: s.battery,
      calibrated: s.calibrated,
      packetRateHz: s.packetRateHz,
      dropped: s.dropped,
      badPackets: s.badPackets,
      lastError: s.lastError,
    })),
  );
  const bluetooth = isWebBluetoothSupported();
  const connected = c.status === 'connected';
  const linked = c.status !== 'disconnected';
  const [error, setError] = useState<string | null>(null);

  const connect = () => {
    setError(null);
    liveHub
      .connectBrace()
      .catch((e: unknown) => setError(e instanceof Error ? e.message : String(e)));
  };

  const rows: [string, string][] = [
    ['Device', c.deviceName ?? '—'],
    ['Source', c.source ? SOURCE_LABEL[c.source] : '—'],
    ['Firmware', c.firmware ?? '—'],
    ['Battery', c.battery === null ? '—' : `${c.battery}%`],
    ['Packet rate', c.packetRateHz === null ? '—' : `${formatNumber(c.packetRateHz, 1)} Hz`],
    ['Dropped packets', linked ? formatNumber(c.dropped) : '—'],
    ['Bad packets', linked ? formatNumber(c.badPackets) : '—'],
    ['Calibrated', c.calibrated === null ? '—' : c.calibrated ? 'Yes' : 'No'],
    ['Last error', c.lastError ?? 'None'],
  ];

  return (
    <>
      <PageHeader
        title="Device & diagnostics"
        description={`Brace connection, battery and data quality. Protocol v${PROTOCOL_VERSION}, devices named ${DEVICE_NAME_PREFIX}XXXX.`}
        actions={
          linked ? (
            <Button variant="outline" onClick={() => void liveHub.disconnect()}>
              Disconnect
            </Button>
          ) : (
            <>
              {bluetooth && (
                <Button onClick={connect}>
                  <Bluetooth aria-hidden="true" /> Connect brace
                </Button>
              )}
              <Button
                variant={bluetooth ? 'outline' : 'default'}
                onClick={() => void liveHub.startDemo()}
              >
                <PlayCircle aria-hidden="true" /> Try demo mode
              </Button>
            </>
          )
        }
      />
      {!bluetooth && <BluetoothUnsupported />}
      {error && (
        <p role="alert" className="text-sm font-medium text-danger-ink">
          {error}
        </p>
      )}

      <div className="grid gap-6 lg:grid-cols-3">
        <SectionCard
          title="Device status"
          actions={<ConnectionBadge info={c} />}
          className="lg:col-span-2"
        >
          <dl className="grid gap-x-6 gap-y-4 text-sm sm:grid-cols-2">
            {rows.map(([k, v]) => (
              <div key={k} className="flex items-center justify-between gap-4 border-b pb-3">
                <dt className="text-muted-foreground">{k}</dt>
                <dd className="text-right tnum font-semibold break-all">{v}</dd>
              </div>
            ))}
          </dl>
        </SectionCard>

        <Commands enabled={connected} />
      </div>

      <RawValues active={linked} />
    </>
  );
}
