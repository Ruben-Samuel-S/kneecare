import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter } from 'react-router';
import { db } from '@/data';
import { useConnection } from '@/store/connection';
import { liveHub } from '@/store/liveHub';
import { useSession } from '@/store/session';
import { useSettings } from '@/store/settings';
import { AppRoutes } from './App';
import { NAV_ITEMS, isNavActive } from './layout/nav';

function renderAt(path: string) {
  return render(
    <MemoryRouter initialEntries={[path]}>
      <AppRoutes />
    </MemoryRouter>,
  );
}

afterEach(async () => {
  await liveHub.disconnect();
});

beforeEach(async () => {
  await liveHub.disconnect();
  useSession.getState().stop();
  useSession.getState().setPatient(null);
  useSettings.getState().setTheme('light');
  await db.delete();
  await db.open();
});

describe('app shell', () => {
  it('Home: hero, real counts and empty recent sessions', async () => {
    renderAt('/');
    expect(screen.getByRole('heading', { level: 1, name: /walk smarter/i })).toBeInTheDocument();
    expect(await screen.findByRole('heading', { name: 'No sessions yet' })).toBeInTheDocument();
    // Patients, Sessions, Strides this week: real counts from IndexedDB (empty → 0)
    await waitFor(() => expect(screen.getAllByText('0')).toHaveLength(3));
    // jsdom has no Web Bluetooth → the unsupported-browser note, demo still offered
    expect(screen.getByText(/bluetooth isn.t available/i)).toBeInTheDocument();
    expect(screen.getAllByRole('button', { name: /try demo mode/i }).length).toBeGreaterThan(0);
  });

  it('Home with Web Bluetooth shows the Connect button instead', () => {
    Object.defineProperty(navigator, 'bluetooth', { value: {}, configurable: true });
    try {
      renderAt('/');
      expect(screen.getByRole('button', { name: /connect brace/i })).toBeInTheDocument();
      expect(screen.queryByText(/bluetooth isn.t available/i)).not.toBeInTheDocument();
    } finally {
      delete (navigator as { bluetooth?: unknown }).bluetooth;
    }
  });

  it('sidebar has every section and marks the current page', () => {
    renderAt('/patients');
    const nav = screen.getByRole('navigation', { name: 'Main' });
    const links = within(nav).getAllByRole('link');
    expect(links.map((l) => l.textContent)).toEqual(NAV_ITEMS.map((i) => i.label));
    expect(within(nav).getByRole('link', { name: 'Patients' })).toHaveAttribute(
      'aria-current',
      'page',
    );
  });

  it.each([
    ['/patients', 'Patients'],
    ['/calibrate', 'Calibration'],
    ['/session/live', 'Live session'],
    ['/session/999', 'Session report'],
    ['/progress', 'Rehabilitation progress'],
    ['/progress/999', 'Rehabilitation progress'],
    ['/validate', 'Validation'],
    ['/device', 'Device & diagnostics'],
    ['/settings', 'Settings'],
    ['/nope', 'Page not found'],
  ])('%s renders "%s"', async (path, title) => {
    renderAt(path);
    expect(await screen.findByRole('heading', { level: 1, name: title })).toBeInTheDocument();
    expect(screen.getByRole('banner', { name: 'Session status' })).toBeInTheDocument();
  });

  it('navigates with the sidebar', async () => {
    renderAt('/');
    await userEvent.click(screen.getByRole('link', { name: 'Validate' }));
    expect(
      await screen.findByRole('heading', { level: 1, name: 'Validation' }),
    ).toBeInTheDocument();
  });

  it('demo mode updates the status bar and opens the live screen', async () => {
    renderAt('/');
    await userEvent.click(screen.getAllByRole('button', { name: /try demo mode/i })[0]!);
    expect(
      await screen.findByRole('heading', { level: 1, name: 'Live session' }),
    ).toBeInTheDocument();
    const bar = screen.getByRole('banner', { name: 'Session status' });
    expect(await within(bar).findByText('Demo mode')).toBeInTheDocument();
    expect(await within(bar).findByText(/^\d+%$/)).toBeInTheDocument();
  });

  it('live screen: dial, controls, Space starts/pauses, Stop saves and opens the report', async () => {
    renderAt('/session/live');
    await userEvent.click(await screen.findByRole('button', { name: /try demo mode/i }));
    expect(await screen.findByRole('meter', { name: 'Knee angle' })).toBeInTheDocument();
    expect(screen.getByRole('switch', { name: /cues on/i })).toBeChecked();
    expect(screen.getByRole('button', { name: /stop/i })).toBeDisabled();

    await userEvent.keyboard(' ');
    expect(useSession.getState().recording).toBe('recording');
    expect(screen.getByRole('button', { name: /mark event/i })).toBeEnabled();
    await userEvent.keyboard(' ');
    expect(useSession.getState().recording).toBe('paused');
    await userEvent.click(screen.getByRole('button', { name: /resume/i }));
    expect(useSession.getState().recording).toBe('recording');

    await userEvent.click(screen.getByRole('switch', { name: /cues on/i }));
    expect(screen.getByRole('switch', { name: /cues off/i })).not.toBeChecked();

    await waitFor(() => expect(liveHub.recordedSamples).toBeGreaterThan(5));
    await userEvent.click(screen.getByRole('button', { name: /stop/i }));
    expect(
      await screen.findByRole('heading', { level: 1, name: 'Session report' }, { timeout: 8000 }),
    ).toBeInTheDocument();
    expect(useSession.getState().recording).toBe('idle');
    expect(await db.sessions.count()).toBe(1);
  });

  it('status bar shows patient, REC and a running timer', async () => {
    useSession.getState().setPatient({ id: 1, code: 'P-007', side: 'R' });
    useSession.getState().start(Date.now() - 65_000);
    renderAt('/');
    const bar = screen.getByRole('banner', { name: 'Session status' });
    expect(within(bar).getByText('P-007 · Right leg')).toBeInTheDocument();
    expect(within(bar).getByRole('status', { name: 'Recording' })).toBeInTheDocument();
    expect(within(bar).getByText('01:05')).toBeInTheDocument();
  });

  it('toggles dark mode from the status bar and from Settings', async () => {
    renderAt('/settings');
    await userEvent.click(screen.getByRole('button', { name: /switch to dark mode/i }));
    expect(document.documentElement).toHaveClass('dark');
    expect(screen.getByRole('switch', { name: 'Dark mode' })).toBeChecked();
    await userEvent.click(screen.getByRole('switch', { name: 'Dark mode' }));
    expect(document.documentElement).not.toHaveClass('dark');
  });

  it('Settings deletes all data after confirmation', async () => {
    await db.patients.add({
      code: 'P-001',
      side: 'L',
      notes: '',
      targets: { swingMinDeg: 40, hyperLimitDeg: 0, cueMode: 1, intensity: 2 },
      createdAt: 1,
    } as never);
    renderAt('/settings');
    await userEvent.click(screen.getByRole('button', { name: /delete all data/i }));
    await userEvent.click(screen.getByRole('button', { name: 'Delete everything' }));
    expect(await screen.findByText('All data deleted')).toBeInTheDocument();
    expect(await db.patients.count()).toBe(0);
  });

  it('Patients lists and searches stored patients', async () => {
    const targets = { swingMinDeg: 45, hyperLimitDeg: -2, cueMode: 3, intensity: 2 } as const;
    await db.patients.bulkAdd([
      { code: 'P-001', side: 'L', notes: 'post-stroke', targets, createdAt: 1 },
      { code: 'P-002', side: 'R', notes: '', targets, createdAt: 2 },
    ] as never);
    renderAt('/patients');
    expect(await screen.findByText('P-001')).toBeInTheDocument();
    expect(screen.getAllByText('Both · 2')).toHaveLength(2);
    await userEvent.type(screen.getByRole('searchbox', { name: 'Search patients' }), 'stroke');
    await waitFor(() => expect(screen.queryByText('P-002')).not.toBeInTheDocument());
    await userEvent.clear(screen.getByRole('searchbox'));
    await userEvent.type(screen.getByRole('searchbox'), 'zzz');
    expect(await screen.findByText('No matches')).toBeInTheDocument();
  });

  it('Progress lists patients and opens one', async () => {
    const targets = { swingMinDeg: 45, hyperLimitDeg: 0, cueMode: 1, intensity: 2 } as const;
    await db.patients.add({ code: 'P-003', side: 'L', notes: '', targets, createdAt: 1 } as never);
    renderAt('/progress');
    await userEvent.click(await screen.findByRole('link', { name: /P-003/ }));
    expect(
      await screen.findByRole('heading', { level: 1, name: 'Progress · P-003' }),
    ).toBeInTheDocument();
    expect(screen.getByText('Not enough sessions yet')).toBeInTheDocument();
  });

  it('Report of a session without strides', async () => {
    const id = await db.sessions.add({
      patientId: null,
      startedAt: Date.UTC(2026, 11, 8, 10),
      endedAt: null,
      source: 'demo',
      fw: null,
      deviceName: null,
      calibration: null,
      targetsUsed: { swingMinDeg: 40, hyperLimitDeg: 0, cueMode: 1, intensity: 2 },
      summary: null,
      gaitCycle: null,
      faults: [],
      markers: [],
      t0: null,
      sampleCount: 0,
      notes: '',
    } as never);
    renderAt(`/session/${id}`);
    expect(await screen.findByText(/Demo brace/)).toBeInTheDocument();
    expect(screen.getByText('Not calibrated in this session')).toBeInTheDocument();
    expect(screen.getAllByText('No strides')).toHaveLength(2);
    expect(screen.getByText('No faults in this session.')).toBeInTheDocument();
  });
});

describe('isNavActive', () => {
  const byLabel = (l: string) => NAV_ITEMS.find((i) => i.label === l)!;
  it('maps routes to sidebar sections', () => {
    expect(isNavActive(byLabel('Home'), '/')).toBe(true);
    expect(isNavActive(byLabel('Home'), '/patients')).toBe(false);
    expect(isNavActive(byLabel('Live Session'), '/calibrate')).toBe(true);
    expect(isNavActive(byLabel('Progress'), '/progress/3')).toBe(true);
    expect(isNavActive(byLabel('Progress'), '/session/12')).toBe(true);
    expect(isNavActive(byLabel('Progress'), '/session/live')).toBe(false);
    expect(isNavActive(byLabel('Live Session'), '/session/live')).toBe(true);
  });
});

describe('Prompt 5 screens (demo brace)', () => {
  it('Device: status, raw live values and commands', async () => {
    await liveHub.startDemo();
    renderAt('/device');
    expect(
      await screen.findByRole('heading', { level: 1, name: 'Device & diagnostics' }),
    ).toBeInTheDocument();
    expect(await screen.findByText('SKO-Brace-DEMO')).toBeInTheDocument();
    expect(screen.getByText('Demo brace')).toBeInTheDocument();
    // raw values refresh from the ring buffer
    expect(await screen.findByText('Knee')).toBeInTheDocument();
    expect(screen.getByText(/Calibrated: on/)).toBeInTheDocument();

    await userEvent.click(screen.getByRole('button', { name: /vibration/i }));
    expect(await screen.findByText('Test vibration cue sent')).toBeInTheDocument();
    await userEvent.click(screen.getByRole('button', { name: /send targets/i }));
    expect(await screen.findByText('Targets sent')).toBeInTheDocument();

    await userEvent.click(screen.getByRole('button', { name: /re-zero/i }));
    await userEvent.click(await screen.findByRole('button', { name: 'Re-zero now' }));
    expect(await screen.findByText(/Re-zero started/)).toBeInTheDocument();

    await userEvent.click(screen.getByRole('button', { name: 'Disconnect' }));
    expect(await screen.findByText('Connect the brace or start demo mode.')).toBeInTheDocument();
  });

  it('Device: commands are disabled with nothing connected', async () => {
    renderAt('/device');
    expect(await screen.findByRole('button', { name: /vibration/i })).toBeDisabled();
    expect(screen.getByRole('button', { name: /re-zero/i })).toBeDisabled();
  });

  it('Calibrate: sensor check ticks both IMUs on the walking demo brace', async () => {
    renderAt('/calibrate');
    await userEvent.click(await screen.findByRole('button', { name: /try demo mode/i }));
    expect(await screen.findByText('Step 1 of 3 · Sensor check')).toBeInTheDocument();
    const next = screen.getByRole('button', { name: /next: stand still/i });
    await waitFor(() => expect(next).toBeEnabled(), { timeout: 8000 });
    expect(screen.getAllByText('Moving')).toHaveLength(2);
    await userEvent.click(next);
    expect(screen.getByText('Step 2 of 3 · Stand still · 3 s')).toBeInTheDocument();
    expect(screen.getByRole('progressbar', { name: 'Stand still progress' })).toHaveAttribute(
      'aria-valuenow',
      '0',
    );
  });

  it('connection banner: reconnecting, then lost with Reconnect', async () => {
    renderAt('/');
    useConnection.getState().update({ status: 'reconnecting', source: 'ble' });
    expect(await screen.findByText(/Reconnecting \(3 tries\)/)).toBeInTheDocument();
    useConnection
      .getState()
      .update({ status: 'lost', lastError: 'Could not reconnect after 3 tries' });
    const alert = await screen.findByRole('alert');
    expect(alert).toHaveTextContent('Could not reconnect after 3 tries');
    expect(within(alert).getByRole('button', { name: /reconnect/i })).toBeInTheDocument();
    expect(screen.getAllByText('Connection lost').length).toBeGreaterThan(0);
    useConnection.getState().reset();
  });
});
