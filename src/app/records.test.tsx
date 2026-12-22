import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter } from 'react-router';
import { DEFAULT_TARGETS } from '@/core/protocol';
import { createPatient, db, saveSession } from '@/data';
import { useConnection } from '@/store/connection';
import { liveHub } from '@/store/liveHub';
import { useSession } from '@/store/session';
import { useSettings } from '@/store/settings';
import { sessionInput } from '@/test/sessionFixtures';
import { loadPages } from '@/test/pages';
import { AppRoutes } from './App';

function renderAt(path: string) {
  return render(
    <MemoryRouter initialEntries={[path]}>
      <AppRoutes />
    </MemoryRouter>,
  );
}

/** Captures what the page "downloads" (Blob URLs and the file names clicked). */
function captureDownloads() {
  const files: { name: string; blob: Blob }[] = [];
  const blobs = new Map<string, Blob>();
  let n = 0;
  URL.createObjectURL = (b: Blob | MediaSource) => {
    const url = `blob:test/${++n}`;
    blobs.set(url, b as Blob);
    return url;
  };
  URL.revokeObjectURL = () => undefined;
  const click = vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(function (
    this: HTMLAnchorElement,
  ) {
    files.push({ name: this.download, blob: blobs.get(this.href)! });
  });
  return { files, restore: () => click.mockRestore() };
}

async function addPatient(code: string, swingMinDeg = 40) {
  const r = await createPatient(db, {
    code,
    side: 'R',
    notes: '',
    targets: { ...DEFAULT_TARGETS, swingMinDeg },
  });
  if (!r.ok) throw new Error('fixture');
  return r.patient;
}

beforeAll(loadPages, 120_000);

beforeEach(async () => {
  await liveHub.disconnect();
  useSession.getState().stop();
  useSession.getState().setPatient(null);
  useSession.getState().setTargets(DEFAULT_TARGETS);
  await db.delete();
  await db.open();
});

afterEach(async () => {
  await liveHub.disconnect();
});

describe('Patients', () => {
  it('creates a patient with targets, rejects a name as code, edits and deletes', async () => {
    const user = userEvent.setup();
    renderAt('/patients');
    await user.click(await screen.findByRole('button', { name: 'New patient' }));
    const dialog = await screen.findByRole('dialog', { name: 'New patient' });
    const code = within(dialog).getByLabelText('Patient code');
    await waitFor(() => expect(code).toHaveValue('P-001'));

    await user.clear(code);
    await user.type(code, 'Jane Doe');
    await user.click(within(dialog).getByRole('button', { name: 'Add patient' }));
    expect(await within(dialog).findByText(/no spaces or names/)).toBeInTheDocument();

    await user.clear(code);
    await user.type(code, 'p-010');
    const swing = within(dialog).getByLabelText('Minimum peak swing flexion (°)');
    await user.clear(swing);
    await user.type(swing, '55');
    await user.click(within(dialog).getByRole('radio', { name: 'Right' }));
    await user.selectOptions(within(dialog).getByLabelText('Cue mode'), 'Both');
    await user.click(within(dialog).getByRole('button', { name: 'Add patient' }));

    expect(await screen.findByText('P-010 added.')).toBeInTheDocument();
    const row = (await screen.findByRole('link', { name: 'P-010' })).closest('tr')!;
    expect(within(row).getByText('≥ 55°')).toBeInTheDocument();
    expect(within(row).getByText('Right leg')).toBeInTheDocument();
    expect(within(row).getByText('Both · 2')).toBeInTheDocument();

    await user.click(within(row).getByRole('button', { name: 'Edit P-010' }));
    const edit = await screen.findByRole('dialog', { name: 'Edit P-010' });
    const swing2 = within(edit).getByLabelText('Minimum peak swing flexion (°)');
    await user.clear(swing2);
    await user.type(swing2, '99');
    await user.click(within(edit).getByRole('button', { name: 'Save changes' }));
    expect(await within(edit).findByText(/70° or less/)).toBeInTheDocument();
    await user.clear(swing2);
    await user.type(swing2, '45');
    await user.click(within(edit).getByRole('button', { name: 'Save changes' }));
    expect(await screen.findByText('≥ 45°')).toBeInTheDocument();

    await user.click(await screen.findByRole('button', { name: 'Delete P-010' }));
    await user.click(await screen.findByRole('button', { name: 'Delete patient' }));
    expect(await screen.findByText('No patients yet')).toBeInTheDocument();
  });

  it('selecting a patient sends their targets to a connected brace', async () => {
    await addPatient('P-002', 52);
    await liveHub.startDemo();
    const user = userEvent.setup();
    renderAt('/patients');
    await user.click(await screen.findByRole('button', { name: 'Select P-002' }));
    expect(
      await screen.findByText('P-002 selected. Targets sent to the brace.'),
    ).toBeInTheDocument();
    expect(useSession.getState().patient).toMatchObject({ code: 'P-002', side: 'R' });
    expect(useSession.getState().targets.swingMinDeg).toBe(52);
    expect(screen.getByRole('button', { name: 'Deselect P-002' })).toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: 'Deselect P-002' }));
    expect(useSession.getState().patient).toBeNull();
    expect(useSession.getState().targets).toEqual(DEFAULT_TARGETS);
  });
});

describe('Session report', () => {
  it('shows KPIs vs the previous session, charts, faults, notes and exports CSV', async () => {
    const p = await addPatient('P-003', 45);
    await saveSession(
      db,
      sessionInput({ patientId: p.id, startedAt: Date.UTC(2026, 11, 1), seed: 2 }),
    );
    const id = await saveSession(
      db,
      sessionInput({
        patientId: p.id,
        startedAt: Date.UTC(2026, 11, 8),
        pattern: 'stiff-knee',
        seed: 3,
        targets: { ...DEFAULT_TARGETS, swingMinDeg: 45 },
      }),
    );
    const downloads = captureDownloads();
    const user = userEvent.setup();
    try {
      renderAt(`/session/${id}`);
      expect(
        await screen.findByRole('heading', { level: 1, name: 'Session report · P-003' }),
      ).toBeInTheDocument();
      expect(screen.getByText('P-003 · Right leg')).toBeInTheDocument();
      expect(screen.getAllByText(/vs last session/).length).toBeGreaterThan(2);
      expect(screen.getByRole('img', { name: /Gait-cycle curve/ })).toBeInTheDocument();
      expect(
        screen.getByRole('img', { name: /Peak swing flexion per stride/ }),
      ).toBeInTheDocument();
      expect(screen.getAllByText('Stiff knee').length).toBeGreaterThan(0);
      expect(screen.getAllByText(/target ≥ 45°/).length).toBeGreaterThan(0);

      await user.type(screen.getByRole('textbox', { name: 'Therapist notes' }), 'Tired today');
      expect(await screen.findByText('Notes saved on this device')).toBeInTheDocument();
      expect((await db.sessions.get(id))?.notes).toBe('Tired today');

      await user.click(screen.getByRole('button', { name: /Strides CSV/ }));
      await user.click(screen.getByRole('button', { name: /Raw samples CSV/ }));
      await waitFor(() => expect(downloads.files).toHaveLength(2));
      expect(downloads.files[0]!.name).toMatch(/^kneecare-P-003-2026-12-08-\d{4}-strides\.csv$/);
      expect((await downloads.files[0]!.blob.text()).split('\n')[0]).toMatch(/^stride,t_start_s/);
      expect(downloads.files[1]!.name).toMatch(/-samples\.csv$/);
      expect((await downloads.files[1]!.blob.text()).split('\n').length).toBeGreaterThan(900);
    } finally {
      downloads.restore();
    }
  });

  it('replays a saved session on the live screen', async () => {
    const id = await saveSession(db, sessionInput({ seconds: 6 }));
    const user = userEvent.setup();
    renderAt(`/session/${id}`);
    await user.click(await screen.findByRole('button', { name: 'Replay' }));
    expect(
      await screen.findByRole('heading', { level: 1, name: 'Live session' }),
    ).toBeInTheDocument();
    await waitFor(() => expect(useConnection.getState().source).toBe('replay'));
    expect(useConnection.getState().deviceName).toMatch(/^Replay · session/);
  });
});

describe('Progress', () => {
  it('shows trends and the session list for a patient with two sessions', async () => {
    const p = await addPatient('P-004');
    await saveSession(
      db,
      sessionInput({ patientId: p.id, startedAt: Date.UTC(2026, 10, 20), seed: 7 }),
    );
    await saveSession(
      db,
      sessionInput({ patientId: p.id, startedAt: Date.UTC(2026, 11, 2), seed: 8 }),
    );
    renderAt(`/progress/${p.id}`);
    expect(
      await screen.findByRole('heading', { level: 1, name: 'Progress · P-004' }),
    ).toBeInTheDocument();
    for (const name of ['Mean peak swing flexion', 'Fault rate', 'Cadence', 'Range of motion']) {
      expect(
        screen.getByRole('img', { name: new RegExp(`^${name} over 2 sessions`) }),
      ).toBeInTheDocument();
    }
    expect(screen.getAllByText(/vs first session/).length).toBeGreaterThan(0);
    const table = screen.getByRole('table');
    expect(within(table).getAllByRole('row')).toHaveLength(3);
  });
});

describe('Data protection', () => {
  const setBackup = (at: number | null) => useSettings.setState({ lastBackupAt: at });
  beforeEach(() => setBackup(null));
  afterEach(() => {
    setBackup(null);
    localStorage.clear();
    Object.defineProperty(navigator, 'storage', { value: undefined, configurable: true });
  });

  it('Home reminds about brace sessions without a backup, not about demo walks', async () => {
    await saveSession(db, sessionInput({ seconds: 6 }));
    const { unmount } = renderAt('/');
    expect(await screen.findByRole('link', { name: 'No patient' })).toBeInTheDocument();
    expect(screen.queryByRole('region', { name: 'Backup reminder' })).not.toBeInTheDocument();
    unmount();

    await saveSession(db, { ...sessionInput({ seconds: 6 }), source: 'ble' });
    renderAt('/');
    expect(await screen.findByRole('region', { name: 'Backup reminder' })).toHaveTextContent(
      '1 brace session has no backup. It is stored only in this browser.',
    );
  });

  it('Settings clears the reminder after a backup and asks the browser to keep the data', async () => {
    await saveSession(db, { ...sessionInput({ seconds: 6 }), source: 'ble' });
    let kept = false;
    Object.defineProperty(navigator, 'storage', {
      configurable: true,
      value: {
        persisted: async () => kept,
        persist: async () => (kept = true),
        estimate: async () => ({ usage: 1_400_000, quota: 120_000_000_000 }),
      },
    });
    const downloads = captureDownloads();
    const user = userEvent.setup();
    try {
      renderAt('/settings');
      expect(await screen.findByText('Not protected')).toBeInTheDocument();
      expect(screen.getByText('1.4 MB of 120 GB')).toBeInTheDocument();
      expect(await screen.findByText('1 brace session not backed up')).toBeInTheDocument();

      await user.click(screen.getByRole('button', { name: 'Protect data' }));
      expect(await screen.findByText('Protected')).toBeInTheDocument();
      expect(screen.queryByRole('button', { name: 'Protect data' })).not.toBeInTheDocument();

      await user.click(screen.getByRole('button', { name: /Export all/ }));
      await waitFor(() =>
        expect(screen.queryByText('1 brace session not backed up')).not.toBeInTheDocument(),
      );
      expect(useSettings.getState().lastBackupAt).not.toBeNull();
      expect(localStorage.getItem('sko-last-backup')).not.toBeNull();
    } finally {
      downloads.restore();
    }
  });
});

describe('Settings backup', () => {
  it('exports all data as JSON and imports it back', async () => {
    const p = await addPatient('P-005');
    await saveSession(db, sessionInput({ patientId: p.id, seconds: 6 }));
    const downloads = captureDownloads();
    const user = userEvent.setup();
    try {
      renderAt('/settings');
      await user.click(await screen.findByRole('button', { name: /Export all/ }));
      expect(await screen.findByText('Exported 1 patients and 1 sessions')).toBeInTheDocument();
      const file = downloads.files[0]!;
      expect(file.name).toMatch(/^kneecare-backup-\d{4}-\d{2}-\d{2}\.json$/);
      const json = await file.blob.text();

      await db.delete();
      await db.open();
      await user.upload(
        screen.getByLabelText('Backup file to import'),
        new File([json], 'backup.json', { type: 'application/json' }),
      );
      expect(await screen.findByText('Imported 1 new patients and 1 sessions')).toBeInTheDocument();
      expect(await db.sessions.count()).toBe(1);

      await user.upload(
        screen.getByLabelText('Backup file to import'),
        new File(['not json'], 'oops.json', { type: 'application/json' }),
      );
      expect(await screen.findByText('oops.json is not a JSON file')).toBeInTheDocument();
    } finally {
      downloads.restore();
    }
  });
});
