import { Download, Trash2, Upload } from 'lucide-react';
import { useState } from 'react';
import { BuildNote } from '@/components/BuildNote';
import { ConfirmDialog } from '@/components/ConfirmDialog';
import { PageHeader } from '@/components/PageHeader';
import { SectionCard } from '@/components/SectionCard';
import { StatusBadge } from '@/components/StatusBadge';
import { Button } from '@/components/ui/button';
import { Label } from '@/components/ui/label';
import { Switch } from '@/components/ui/switch';
import { PROTOCOL_VERSION } from '@/core/protocol';
import { clearAllData, db } from '@/data';
import { useSettings } from '@/store/settings';

/** Settings (plan 3 / 7): theme, data export/import, delete all data. */
export function SettingsPage() {
  const theme = useSettings((s) => s.theme);
  const setTheme = useSettings((s) => s.setTheme);
  const [deleted, setDeleted] = useState(false);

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
          </dl>
        </SectionCard>

        <SectionCard
          title="Your data"
          description="Patients, sessions, strides and validation runs."
          className="lg:col-span-2"
        >
          <div className="flex flex-wrap items-center gap-3">
            <Button variant="outline" disabled>
              <Download aria-hidden="true" /> Export all (JSON)
            </Button>
            <Button variant="outline" disabled>
              <Upload aria-hidden="true" /> Import
            </Button>
            <ConfirmDialog
              trigger={
                <Button variant="destructive">
                  <Trash2 aria-hidden="true" /> Delete all data
                </Button>
              }
              title="Delete all data?"
              description="This permanently removes every patient, session, stride and validation run stored in this browser. It cannot be undone. Export first if you need a copy."
              confirmLabel="Delete everything"
              destructive
              onConfirm={async () => {
                await clearAllData(db);
                setDeleted(true);
              }}
            />
            {deleted && (
              <span role="status">
                <StatusBadge tone="success">All data deleted</StatusBadge>
              </span>
            )}
          </div>
          <BuildNote className="mt-4">Export and import arrive in Prompt 6</BuildNote>
        </SectionCard>
      </div>
    </>
  );
}
