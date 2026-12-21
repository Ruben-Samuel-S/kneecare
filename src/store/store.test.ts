import { DISCONNECTED, useConnection } from './connection';
import { EMPTY_KPIS, useLive } from './live';
import { elapsedMs, useSession } from './session';
import { useSettings } from './settings';

describe('session store', () => {
  beforeEach(() => useSession.getState().stop());

  it('times recording, excluding pauses', () => {
    const s = useSession.getState();
    s.start(1000);
    expect(useSession.getState().recording).toBe('recording');
    expect(elapsedMs(useSession.getState(), 4000)).toBe(3000);
    useSession.getState().pause(5000);
    expect(useSession.getState().recording).toBe('paused');
    expect(elapsedMs(useSession.getState(), 99_000)).toBe(4000);
    useSession.getState().start(10_000);
    expect(elapsedMs(useSession.getState(), 12_000)).toBe(6000);
    useSession.getState().stop();
    expect(elapsedMs(useSession.getState(), 20_000)).toBe(0);
  });

  it('ignores a second start and a pause while idle', () => {
    useSession.getState().start(1000);
    useSession.getState().start(5000);
    expect(useSession.getState().runningSince).toBe(1000);
    useSession.getState().stop();
    useSession.getState().pause(2000);
    expect(useSession.getState().recording).toBe('idle');
  });

  it('holds the selected patient', () => {
    useSession.getState().setPatient({ id: 1, code: 'P-001', side: 'L' });
    expect(useSession.getState().patient?.code).toBe('P-001');
    useSession.getState().setPatient(null);
    expect(useSession.getState().patient).toBeNull();
  });
});

describe('connection store', () => {
  it('updates and resets', () => {
    useConnection.getState().update({ status: 'connected', source: 'demo', battery: 42 });
    expect(useConnection.getState()).toMatchObject({ status: 'connected', battery: 42 });
    useConnection.getState().reset();
    expect(useConnection.getState()).toMatchObject(DISCONNECTED);
  });
});

describe('live store', () => {
  beforeEach(() => useLive.getState().resetLive());

  it('applies worker updates and keeps the newest alert of each fault type', () => {
    const fault = (v: number, type: 'stiff-knee' | 'hyperextension' = 'stiff-knee') => ({
      type,
      t: v,
      valueDeg: v,
      limitDeg: 40,
      strideIdx: null,
    });
    const kpis = { ...EMPTY_KPIS, strides: 4 };
    useLive
      .getState()
      .applyUpdate({ strides: [], faults: [fault(1), fault(2, 'hyperextension')], kpis });
    useLive.getState().applyUpdate({ strides: [], faults: [fault(3), fault(4)], kpis });
    const s = useLive.getState();
    expect(s.kpis.strides).toBe(4);
    expect(s.alerts.map((a) => a.fault.valueDeg)).toEqual([2, 4]);
    useLive.getState().dismissAlert(s.alerts[0]!.id);
    expect(useLive.getState().alerts).toHaveLength(1);
    useLive.getState().applyUpdate({ strides: [], faults: [], kpis: EMPTY_KPIS });
    expect(useLive.getState().alerts).toHaveLength(1);
  });
});

describe('settings store', () => {
  it('toggles the theme on <html> and saves it', () => {
    useSettings.getState().setTheme('light');
    useSettings.getState().toggleTheme();
    expect(useSettings.getState().theme).toBe('dark');
    expect(document.documentElement).toHaveClass('dark');
    expect(localStorage.getItem('sko-theme')).toBe('dark');
    useSettings.getState().toggleTheme();
    expect(document.documentElement).not.toHaveClass('dark');
  });
});
