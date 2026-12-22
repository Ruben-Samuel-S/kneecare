import { Download, ShieldCheck, Trash2, Upload } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import { ConfirmDialog } from '@/components/ConfirmDialog';
import { PageHeader } from '@/components/PageHeader';
import { SectionCard } from '@/components/SectionCard';
import { StatusBadge, type StatusTone } from '@/components/StatusBadge';
import { Button } from '@/components/ui/button';
import { Label } from '@/components/ui/label';
import { Switch } from '@/components/ui/switch';
import { PROTOCOL_VERSION } from '@/core/protocol';
import {
  backupFileName,
  clearAllData,
  countBraceSessionsSince,
  db,
  exportAll,
  importAll,
} from '@/data';
import { downloadText } from '@/lib/download';
import { formatBytes, formatDateTime } from '@/lib/format';
import { getStorageStatus, isBackupDue, protectStorage, type StorageStatus } from '@/lib/storage';
import { useLiveQuery } from '@/lib/useLiveQuery';
import { selectPatient } from '@/store/liveActions';
import { useSettings } from '@/store/settings';

function ProtectionBadge({ storage }: { storage: StorageStatus | null }) {
  if (!storage) return <>—</>;
  if (storage.protected === null) return <StatusBadge tone="neutral">Unknown</StatusBadge>;
  return storage.protected ? (
    <StatusBadge tone="success">Protected</StatusBadge>
  ) : (
    <StatusBadge tone="warning">Not protected</StatusBadge>
  );
}

/** Settings (plan 3 / 7): theme, data export/import, delete all data. */
export function SettingsPage() {
  const theme = useSettings((s) => s.theme);
  const setTheme = useSettings((s) => s.setTheme);
  const [status, setStatus] = useState<{ tone: StatusTone; text: string } | null>(null);
  const [busy, setBusy] = useState<'export' | 'import' | null>(null);
  const fileInput = useRef<HTMLInputElement>(null);
  const [storage, setStorage] = useState<StorageStatus | null>(null);
  const lastBackupAt = useSettings((s) => s.lastBackupAt);
  const setLastBackup = useSettings((s) => s.setLastBackup);
  const { data: notBackedUp = 0 } = useLiveQuery(
    () => countBraceSessionsSince(db, lastBackupAt),
    [lastBackupAt],
  );

  const refreshStorage = () => void getStorageStatus().then(setStorage);
  useEffect(refreshStorage, []);

  const protect = async () => {
    const granted = await protectStorage();
    refreshStorage();
    setStatus(
      granted
        ? { tone: 'success', text: 'The browser will keep this data' }
        : { tone: 'warning', text: 'The browser said no for now' },
    );
  };

  const exportData = async () => {
    setBusy('export');
    setStatus(null);
    try {
      const data = await exportAll(db);
      downloadText(backupFileName(), JSON.stringify(data), 'application/json');
      setLastBackup(data.exportedAt);
      setStatus({
        tone: 'success',
        text: `Exported ${data.patients.length} patients and ${data.sessions.length} sessions`,
      });
    } catch (e) {
      setStatus({ tone: 'danger', text: `Export failed: ${e instanceof Error ? e.message : e}` });
    } finally {
      setBusy(null);
    }
  };

  const importFile = async (file: File) => {
    setBusy('import');
    setStatus(null);
    try {
      let json: unknown;
      try {
        json = JSON.parse(await file.text());
      } catch {
        setStatus({ tone: 'danger', text: `${file.name} is not a JSON file` });
        return;
      }
      const r = await importAll(db, json);
      if (!r.ok) {
        setStatus({ tone: 'danger', text: `Import failed: ${r.error}` });
        return;
      }
      const { patientsAdded, patientsMatched, sessionsAdded, sessionsSkipped } = r.report;
      setStatus({
        tone: 'success',
        text:
          `Imported ${patientsAdded} new patients and ${sessionsAdded} sessions` +
          (patientsMatched ? `; ${patientsMatched} patients already existed` : '') +
          (sessionsSkipped ? `; ${sessionsSkipped} sessions were already here` : ''),
      });
    } finally {
      setBusy(null);
      refreshStorage();
      if (fileInput.current) fileInput.current.value = '';
    }
  };

  return (
    <>
      <PageHeader
        title="Settings"
        description="Appearance and the data stored in this browser. Nothing leaves this device."
      />

      <div className="grid gap-6 lg:grid-cols-2">
        <SectionCard title="Appearance">
          <div className="flex items-center justify-between gap-4">
            <div>
              <Label htmlFor="dark-mode" className="text-sm font-medium">
                Dark mode
              </Label>
              <p className="text-sm text-muted-foreground">Easier on the eyes in dim rooms.</p>
            </div>
            <Switch
              id="dark-mode"
              checked={theme === 'dark'}
              onCheckedChange={(on) => setTheme(on ? 'dark' : 'light')}
            />
          </div>
        </SectionCard>

        <SectionCard title="About">
          <dl className="grid grid-cols-2 gap-y-2 text-sm">
            <dt className="text-muted-foreground">App</dt>
            <dd className="font-semibold">KNEECARE v{__APP_VERSION__}</dd>
            <dt className="text-muted-foreground">BLE protocol</dt>
            <dd className="font-semibold">v{PROTOCOL_VERSION}</dd>
            <dt className="text-muted-foreground">Storage</dt>
            <dd className="font-semibold">This browser only (IndexedDB)</dd>
            <dt className="text-muted-foreground">Protection</dt>
            <dd className="font-semibold">
              <ProtectionBadge storage={storage} />
            </dd>
            <dt className="text-muted-foreground">Space used</dt>
            <dd className="tnum font-semibold">
              {storage?.usedBytes == null
                ? '—'
                : `${formatBytes(storage.usedBytes)}${
                    storage.quotaBytes ? ` of ${formatBytes(storage.quotaBytes)}` : ''
                  }`}
            </dd>
          </dl>
        </SectionCard>

        <SectionCard
          title="Your data"
          description="Patients, sessions, strides and validation runs."
          className="lg:col-span-2"
        >
          {storage?.protected === false && (
            <div className="mb-5 flex flex-wrap items-center gap-x-4 gap-y-3 rounded-input border border-warning/40 bg-warning/10 px-4 py-3 text-sm">
              <p className="min-w-44 flex-1">
                <span className="font-semibold">
                  The browser may delete this data if the disk runs low.
                </span>{' '}
                Ask it to keep the data. Chrome and Edge agree sooner if KNEECARE is installed as an
                app or bookmarked.
              </p>
              <Button size="sm" variant="outline" onClick={() => void protect()}>
                <ShieldCheck aria-hidden="true" /> Protect data
              </Button>
            </div>
          )}
          <p className="mb-4 flex flex-wrap items-center gap-x-3 gap-y-2 text-sm">
            <span>
              <span className="text-muted-foreground">Last backup:</span>{' '}
              <span className="font-semibold">
                {lastBackupAt === null ? 'never' : formatDateTime(lastBackupAt)}
              </span>
            </span>
            {isBackupDue(notBackedUp, lastBackupAt) && (
              <StatusBadge tone="warning">
                {notBackedUp} brace {notBackedUp === 1 ? 'session' : 'sessions'} not backed up
              </StatusBadge>
            )}
          </p>
          <div className="flex flex-wrap items-center gap-3">
            <Button variant="outline" onClick={exportData} disabled={busy !== null}>
              <Download aria-hidden="true" />{' '}
              {busy === 'export' ? 'Exporting…' : 'Export all (JSON)'}
            </Button>
            <Button
              variant="outline"
              onClick={() => fileInput.current?.click()}
              disabled={busy !== null}
            >
              <Upload aria-hidden="true" /> {busy === 'import' ? 'Importing…' : 'Import'}
            </Button>
            <input
              ref={fileInput}
              type="file"
              accept="application/json,.json"
              className="sr-only"
              tabIndex={-1}
              aria-label="Backup file to import"
              onChange={(e) => {
                const file = e.target.files?.[0];
                if (file) void importFile(file);
              }}
            />
            <ConfirmDialog
              trigger={
                <Button variant="destructive" disabled={busy !== null}>
                  <Trash2 aria-hidden="true" /> Delete all data
                </Button>
              }
              title="Delete all data?"
              description="This permanently removes every patient, session, stride and validation run stored in this browser. It cannot be undone. Export first if you need a copy."
              confirmLabel="Delete everything"
              destructive
              onConfirm={async () => {
                await clearAllData(db);
                await selectPatient(null);
                refreshStorage();
                setStatus({ tone: 'success', text: 'All data deleted' });
              }}
            />
          </div>
          <p className="mt-3 text-sm text-muted-foreground">
            The backup is one JSON file with raw brace data included. Import adds its records to
            what is here: patients are matched by code and sessions already present are skipped.
          </p>
          <div role="status" aria-live="polite" className="mt-3 empty:hidden">
            {status && <StatusBadge tone={status.tone}>{status.text}</StatusBadge>}
          </div>
        </SectionCard>
      </div>
    </>
  );
}
