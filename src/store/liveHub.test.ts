import { CUE_MODE, CUE_TYPE, DEFAULT_TARGETS, encodeSetTargets } from '@/core/protocol';
import { MockSource } from '@/core/sources';
import { createInlineAnalysisWorker } from '@/core/workers';
import type { SaveSessionInput } from '@/data';
import { FakeBluetooth, chooserCancelled, sample } from '@/test/fakeBluetooth';
import { DISCONNECTED, useConnection } from './connection';
import { useLive } from './live';
import { LiveHub } from './liveHub';
import { useSession } from './session';

/** Sessions "saved" by the hub under test (IndexedDB is tested in src/data). */
let saved: SaveSessionInput[] = [];
let failSaves = 0;

function newHub() {
  saved = [];
  failSaves = 0;
  return new LiveHub({
    createWorker: createInlineAnalysisWorker,
    save: (input) => {
      if (failSaves > 0) {
        failSaves--;
        return Promise.reject(new Error('disk full'));
      }
      saved.push(input);
      return Promise.resolve(saved.length);
    },
  });
}

describe('LiveHub', () => {
  let hub: LiveHub;

  beforeEach(() => {
    vi.useFakeTimers();
    useSession.getState().stop();
    useSession.getState().setTargets(DEFAULT_TARGETS);
    useLive.getState().resetLive();
    useLive.getState().setResult(null);
    hub = newHub();
  });

  afterEach(async () => {
    await hub.dispose();
    vi.useRealTimers();
  });

  it('demo: streams into the ring buffer and reports connection stats', async () => {
    await hub.startDemo({ now: () => Date.now(), seed: 7 });
    expect(useConnection.getState()).toMatchObject({
      status: 'connected',
      source: 'demo',
      deviceName: 'SKO-Brace-DEMO',
    });
    expect(hub.currentSource).toBeInstanceOf(MockSource);
    await vi.advanceTimersByTimeAsync(3000);
    expect(hub.buffer.size).toBeGreaterThan(120);
    expect(useConnection.getState().packetRateHz).toBeGreaterThan(40);
    // nothing is recorded or analysed until Start
    expect(hub.recordedSamples).toBe(0);
    expect(useLive.getState().kpis.strides).toBe(0);

    await hub.disconnect();
    expect(useConnection.getState()).toMatchObject(DISCONNECTED);
    expect(hub.buffer.size).toBe(0);
    expect(hub.currentSource).toBeNull();
  });

  it('records, pauses, analyses in the worker and returns the session on stop', async () => {
    await hub.startDemo({ now: () => Date.now(), seed: 11, pattern: 'stiff-knee' });
    await vi.advanceTimersByTimeAsync(1000);
    hub.startRecording();
    expect(useSession.getState().recording).toBe('recording');
    await vi.advanceTimersByTimeAsync(12_000);

    const kpis = useLive.getState().kpis;
    expect(kpis.strides).toBeGreaterThan(5);
    expect(kpis.stiffKneeCount).toBeGreaterThan(0);
    expect(useLive.getState().alerts.length).toBeGreaterThan(0);
    expect(useLive.getState().alerts.length).toBeLessThanOrEqual(3);
    expect(hub.events.some((e) => e.type === 'heelStrike')).toBe(true);
    expect(hub.mark()).not.toBeNull();

    hub.pauseRecording();
    expect(useSession.getState().recording).toBe('paused');
    const atPause = hub.recordedSamples;
    await vi.advanceTimersByTimeAsync(2000);
    expect(hub.recordedSamples).toBe(atPause);
    hub.startRecording(); // resume
    expect(useSession.getState().recording).toBe('recording');
    await vi.advanceTimersByTimeAsync(2000);
    expect(hub.recordedSamples).toBeGreaterThan(atPause);

    const done = hub.stopRecording();
    await vi.advanceTimersByTimeAsync(10);
    const result = await done;
    expect(result).not.toBeNull();
    expect(useSession.getState().recording).toBe('idle');
    expect(useLive.getState().lastResult).toBe(result);
    const { recording, analysis } = result!;
    expect(recording.chunks.length).toBeGreaterThanOrEqual(2);
    expect(recording.markers).toHaveLength(1);
    expect(recording.strides).toBe(analysis.strides);
    expect(analysis.summary.strideCount).toBe(analysis.strides.length);
    expect(analysis.summary.stiffKneeCount).toBeGreaterThan(0);

    // Stop saved the session with what the report needs.
    expect(result!.sessionId).toBe(1);
    expect(result!.saveError).toBeNull();
    expect(saved).toHaveLength(1);
    expect(saved[0]).toMatchObject({
      patientId: null,
      source: 'demo',
      deviceName: 'SKO-Brace-DEMO',
      targetsUsed: DEFAULT_TARGETS,
      sampleCount: recording.sampleCount,
      summary: analysis.summary,
      calibration: null,
    });
    expect(saved[0]!.chunks).toBe(recording.chunks);

    // a second stop is a no-op
    expect(await hub.stopRecording()).toBeNull();
  });

  it('saves under the active patient with matching calibration; a failed save can be retried', async () => {
    await hub.startDemo({ now: () => Date.now() });
    useSession.getState().setPatient({ id: 7, code: 'P-007', side: 'R' });
    useSession.getState().setCalibration({
      at: 1,
      source: 'demo',
      deviceName: 'SKO-Brace-DEMO',
      zeroDeg: 0.4,
      bendPeakDeg: 63,
    });
    hub.startRecording();
    await vi.advanceTimersByTimeAsync(3000);
    failSaves = 1;
    const done = hub.stopRecording();
    await vi.advanceTimersByTimeAsync(10);
    const result = await done;
    expect(result?.sessionId).toBeNull();
    expect(result?.saveError).toMatch(/disk full/);
    expect(saved).toHaveLength(0);

    const retried = await hub.retrySave();
    expect(retried?.sessionId).toBe(1);
    expect(useLive.getState().lastResult?.saveError).toBeNull();
    expect(saved[0]).toMatchObject({
      patientId: 7,
      calibration: { zeroDeg: 0.4, bendPeakDeg: 63, deviceName: 'SKO-Brace-DEMO' },
    });
    // nothing left to save
    expect((await hub.retrySave())?.sessionId).toBe(1);
    expect(saved).toHaveLength(1);
    useSession.getState().setPatient(null);
    useSession.getState().setCalibration(null);
  });

  it('a recording with no samples is not saved; replay streams saved samples', async () => {
    const samples = Array.from({ length: 50 }, (_, i) => sample(i));
    await hub.startReplay(samples, { name: 'Replay · test', now: () => Date.now() });
    expect(useConnection.getState()).toMatchObject({
      status: 'connected',
      source: 'replay',
      deviceName: 'Replay · test',
    });
    hub.pauseRecording();
    hub.startRecording();
    hub.pauseRecording(); // paused before any sample arrived
    const done = hub.stopRecording();
    await vi.advanceTimersByTimeAsync(10);
    const r = await done;
    expect(r).toMatchObject({ sessionId: null, saveError: null });
    expect(saved).toHaveLength(0);
    await vi.advanceTimersByTimeAsync(500);
    expect(hub.buffer.size).toBeGreaterThan(10);
  });

  it('cue toggle and targets go to the store (and the brace)', async () => {
    await hub.startDemo({ now: () => Date.now() });
    const source = hub.currentSource as MockSource;
    hub.setCueEnabled(false);
    expect(useSession.getState().targets.cueMode).toBe(CUE_MODE.OFF);
    hub.setTargets({ ...DEFAULT_TARGETS, cueMode: CUE_MODE.BOTH, swingMinDeg: 45 });
    hub.setCueEnabled(false);
    hub.setCueEnabled(true);
    expect(useSession.getState().targets).toMatchObject({
      cueMode: CUE_MODE.BOTH,
      swingMinDeg: 45,
    });
    hub.setDemoPattern('hyperextension');
    expect(source.simulator).toBeDefined();
  });

  it('does nothing when recording without a source, and mark needs data', async () => {
    hub.startRecording();
    expect(useSession.getState().recording).toBe('idle');
    expect(hub.mark()).toBeNull();
    expect(await hub.stopRecording()).toBeNull();
  });

  it('disconnect stops a running recording and keeps its result', async () => {
    await hub.startDemo({ now: () => Date.now(), seed: 5 });
    hub.startRecording();
    await vi.advanceTimersByTimeAsync(4000);
    const done = hub.disconnect();
    await vi.advanceTimersByTimeAsync(10);
    await done;
    expect(useSession.getState().recording).toBe('idle');
    expect(useLive.getState().lastResult?.recording.sampleCount).toBeGreaterThan(150);
  });

  it('reports a failed connect and stays disconnected', async () => {
    const source = new MockSource({ now: () => Date.now() });
    vi.spyOn(source, 'connect').mockRejectedValue(new Error('no brace'));
    await expect(hub.attach(source)).rejects.toThrow('no brace');
    expect(useConnection.getState()).toMatchObject({
      status: 'disconnected',
      lastError: 'no brace',
    });
  });
});

describe('LiveHub with a Bluetooth brace', () => {
  let hub: LiveHub;

  beforeEach(() => {
    vi.useFakeTimers();
    useSession.getState().stop();
    useSession.getState().setTargets(DEFAULT_TARGETS);
    hub = newHub();
  });

  afterEach(async () => {
    await hub.dispose();
    vi.useRealTimers();
  });

  it('pairs, sends targets and START_STREAM, and shows the device', async () => {
    const bt = new FakeBluetooth();
    expect(await hub.connectBrace({ bluetooth: bt })).toBe(true);
    expect(useConnection.getState()).toMatchObject({
      status: 'connected',
      source: 'ble',
      deviceName: 'SKO-Brace-1A2B',
      firmware: '1.2.3',
      battery: 64,
    });
    expect(bt.brace.control.writes.map((w) => w[0])).toEqual([0x20, 0x01]);
    bt.brace.sendSample(sample(1));
    expect(hub.buffer.size).toBe(1);

    await hub.testCue(CUE_TYPE.AUDIO);
    await hub.calibrateStanding();
    await hub.resendTargets();
    expect(bt.brace.control.writes.slice(2).map((w) => Array.from(w))).toEqual([
      [0x30, 2],
      [0x10],
      Array.from(encodeSetTargets(DEFAULT_TARGETS)),
    ]);
    hub.setDemoActivity('standing'); // no-op for a real brace
  });

  it('returns false when the chooser is closed, and reports other errors', async () => {
    const bt = new FakeBluetooth();
    bt.error = chooserCancelled();
    expect(await hub.connectBrace({ bluetooth: bt })).toBe(false);
    expect(useConnection.getState().status).toBe('disconnected');
    expect(useConnection.getState().lastError).toBeNull();

    bt.error = new Error('Bluetooth adapter not available.');
    await expect(hub.connectBrace({ bluetooth: bt })).rejects.toThrow('adapter');
    expect(useConnection.getState().lastError).toBe('Bluetooth adapter not available.');
  });

  it('link lost: reconnecting, then lost after 3 tries; recording stays open; Reconnect resumes', async () => {
    const bt = new FakeBluetooth();
    await hub.connectBrace({ bluetooth: bt, reconnectDelaysMs: [10, 10, 10] });
    hub.startRecording();
    bt.brace.sendSample(sample(1));

    bt.brace.failConnects = 3;
    bt.brace.dropLink();
    expect(useConnection.getState().status).toBe('reconnecting');
    await vi.advanceTimersByTimeAsync(50);
    expect(useConnection.getState()).toMatchObject({ status: 'lost', source: 'ble' });
    expect(useConnection.getState().lastError).toMatch(/after 3 tries/);
    expect(useSession.getState().recording).toBe('recording');
    await expect(hub.testCue(CUE_TYPE.VIBRATION)).rejects.toThrow('not connected');

    bt.brace.control.writes.length = 0;
    await hub.reconnect();
    expect(useConnection.getState().status).toBe('connected');
    expect(bt.brace.control.writes.map((w) => w[0])).toEqual([0x20, 0x01]);
    bt.brace.sendSample(sample(2));
    expect(hub.recordedSamples).toBe(2);

    const done = hub.stopRecording();
    await vi.advanceTimersByTimeAsync(10);
    expect((await done)?.recording.sampleCount).toBe(2);
  });

  it('device commands need a source', async () => {
    await expect(hub.testCue(CUE_TYPE.VIBRATION)).rejects.toThrow('No brace connected');
    await hub.reconnect(); // nothing to reconnect: no-op
  });

  it('demo: activity switches the simulator', async () => {
    await hub.startDemo({ now: () => Date.now() });
    hub.setDemoActivity('bending');
    expect((hub.currentSource as MockSource).simulator.activity).toBe('bending');
    await hub.calibrateStanding();
    expect((hub.currentSource as MockSource).simulator.calibrating).toBe(true);
  });
});
