import type { FaultEvent, GaitEvent, SessionAnalysis } from '@/core/analysis';
import { CHUNK_MS, RingBuffer, SessionRecorder } from '@/core/buffer';
import {
  CUE_MODE,
  encodeCalibrateStanding,
  encodeSetTargets,
  encodeTestCue,
  encodeStartStream,
  encodeStopStream,
  type CueMode,
  type CueType,
  type Sample,
  type Targets,
} from '@/core/protocol';
import {
  BleSource,
  MockSource,
  ReplaySource,
  type Activity,
  type BleSourceOptions,
  type ConnectionState,
  type DataSource,
  type GaitPattern,
  type MockSourceOptions,
  type ReplayOptions,
  type Unsubscribe,
} from '@/core/sources';
import {
  createAnalysisWorker,
  createInlineAnalysisWorker,
  onAnalysisMessage,
  type AnalysisRequest,
  type AnalysisResponse,
  type AnalysisWorkerLike,
} from '@/core/workers';
import { db, type CalibrationInfo } from '@/data/db';
import { saveSession, type SaveSessionInput } from '@/data/sessions';
import { protectStorage } from '@/lib/storage';
import { DISCONNECTED, useConnection } from './connection';
import { useLive, type SessionResult } from './live';
import { useSession } from './session';

/** Last 30 s at up to 100 Hz: what the live dial, leg and chart read from. */
export const LIVE_BUFFER_CAPACITY = 3000;
/** How often samples are batched to the worker and stats are refreshed (ms). */
const FLUSH_MS = 100;
const STATS_MS = 1000;
const REQUEST_TIMEOUT_MS = 15_000;

export interface LiveHubOptions {
  createWorker?: () => AnalysisWorkerLike;
  /** Stores a stopped session and returns its id (default: IndexedDB). */
  save?: (input: SaveSessionInput) => Promise<number>;
}

/** What is fixed when recording starts. */
interface RecordingMeta {
  patientId: number | null;
  targetsUsed: Targets;
}

const defaultWorker = (): AnalysisWorkerLike =>
  typeof Worker === 'undefined' ? createInlineAnalysisWorker() : createAnalysisWorker();

/**
 * The live session engine (plan Section 4.2), outside React:
 * source → ring buffer (UI reads it each animation frame) → batches to the analysis worker
 * → KPIs / alerts in the `useLive` store, and → the session recorder while recording.
 * Samples never pass through React state.
 */
export class LiveHub {
  readonly buffer = new RingBuffer(LIVE_BUFFER_CAPACITY);
  /** Recent analysis output for the chart (sample time), trimmed to the buffer window. */
  readonly events: GaitEvent[] = [];
  readonly faults: FaultEvent[] = [];
  readonly markers: number[] = [];

  private readonly createWorker: () => AnalysisWorkerLike;
  private readonly save: (input: SaveSessionInput) => Promise<number>;
  private meta: RecordingMeta | null = null;
  private unsaved: SaveSessionInput | null = null;
  private source: DataSource | null = null;
  private unsubs: Unsubscribe[] = [];
  private worker: AnalysisWorkerLike | null = null;
  private pending: Sample[] = [];
  private recorder: SessionRecorder | null = null;
  private timer: ReturnType<typeof setInterval> | null = null;
  private lastStatsAt = 0;
  private nextRequestId = 1;
  private readonly waiting = new Map<
    number,
    { resolve: (a: SessionAnalysis) => void; reject: (e: Error) => void }
  >();
  private lastCueMode: CueMode = CUE_MODE.VIBRATION;

  constructor(opts: LiveHubOptions = {}) {
    this.createWorker = opts.createWorker ?? defaultWorker;
    this.save = opts.save ?? ((input) => saveSession(db, input));
  }

  get currentSource(): DataSource | null {
    return this.source;
  }

  /** Samples recorded so far in the current session. */
  get recordedSamples(): number {
    return this.recorder?.sampleCount ?? 0;
  }

  /** Connect the demo brace (MockSource) and start streaming. */
  async startDemo(opts: MockSourceOptions = {}): Promise<void> {
    await this.attach(
      new MockSource({ calibrated: true, seed: (Date.now() % 99_991) + 1, ...opts }),
    );
  }

  /** Play recorded samples (a saved session or a CSV) through the live screen. */
  async startReplay(samples: readonly Sample[], opts: ReplayOptions = {}): Promise<void> {
    await this.attach(new ReplaySource(samples, opts));
  }

  /**
   * Pair and connect a brace over Web Bluetooth. Call straight from a click handler: the
   * device chooser needs the user gesture. Returns false if the user closed the chooser.
   */
  async connectBrace(opts: BleSourceOptions = {}): Promise<boolean> {
    const source = new BleSource(opts);
    try {
      await source.requestDevice();
    } catch (err) {
      if (err instanceof Error && err.name === 'BleCancelledError') return false;
      useConnection
        .getState()
        .update({ lastError: err instanceof Error ? err.message : String(err) });
      throw err;
    }
    await this.attach(source);
    return true;
  }

  /**
   * After the link was lost for good ('lost'): try the same device again, then restore
   * targets and the stream. A running recording carries on.
   */
  async reconnect(): Promise<void> {
    const source = this.source;
    if (!source) return;
    useConnection.getState().update({ status: 'connecting', lastError: null });
    await source.connect();
    await source.send(encodeSetTargets(useSession.getState().targets));
    await source.send(encodeStartStream());
  }

  /** Use `source` as the live source: connect, send targets, start streaming. */
  async attach(source: DataSource): Promise<void> {
    await this.disconnect();
    this.source = source;
    useConnection.getState().update({ ...DISCONNECTED, status: 'connecting', source: source.kind });
    this.unsubs.push(
      source.onSample((s) => this.onSample(s)),
      source.onStatus((st) =>
        useConnection
          .getState()
          .update({ firmware: st.firmware, battery: st.battery, calibrated: st.calibrated }),
      ),
      source.onStateChange((state, error) => this.onSourceState(state, error)),
    );
    try {
      await source.connect();
      useConnection.getState().update({ deviceName: source.deviceName });
      await source.send(encodeSetTargets(useSession.getState().targets));
      await source.send(encodeStartStream());
    } catch (err) {
      const message = err instanceof Error ? err.message : String(err);
      await this.disconnect();
      useConnection.getState().update({ lastError: message });
      throw err;
    }
    this.timer = setInterval(() => this.tick(), FLUSH_MS);
  }

  /** Stop streaming and release the source. A running recording is stopped first. */
  async disconnect(): Promise<void> {
    if (useSession.getState().recording !== 'idle') await this.stopRecording().catch(() => null);
    if (this.timer !== null) clearInterval(this.timer);
    this.timer = null;
    for (const u of this.unsubs) u();
    this.unsubs = [];
    const s = this.source;
    this.source = null;
    if (s) {
      await s.send(encodeStopStream()).catch(() => undefined);
      await s.disconnect().catch(() => undefined);
    }
    this.pending = [];
    this.buffer.clear();
    this.events.length = 0;
    this.faults.length = 0;
    this.markers.length = 0;
    useConnection.getState().reset();
  }

  /** Start (or resume) recording. */
  startRecording(): void {
    const session = useSession.getState();
    if (!this.source || session.recording === 'recording') return;
    if (session.recording === 'paused') {
      session.start();
      return;
    }
    this.recorder = new SessionRecorder(Date.now(), CHUNK_MS);
    this.meta = { patientId: session.patient?.id ?? null, targetsUsed: session.targets };
    this.events.length = 0;
    this.faults.length = 0;
    this.markers.length = 0;
    useLive.getState().resetLive();
    useLive.getState().setResult(null);
    this.post({ type: 'start', options: { targets: session.targets } });
    session.start();
  }

  pauseRecording(): void {
    this.flush();
    useSession.getState().pause();
  }

  /**
   * Stop recording, save the session to this device and return it (also kept in
   * `useLive().lastResult`). A failed save is reported in `saveError`; `retrySave()` tries again.
   */
  async stopRecording(): Promise<SessionResult | null> {
    const session = useSession.getState();
    const recorder = this.recorder;
    if (session.recording === 'idle' || !recorder) return null;
    this.flush();
    this.recorder = null;
    session.stop();
    const analysis = await this.request((id) => ({ type: 'finish', id }));
    const raw = recorder.finish();
    // The worker's final analysis also holds the strides closed by finish().
    const recording = { ...raw, strides: analysis.strides, faults: analysis.faults };
    const meta = this.meta ?? { patientId: null, targetsUsed: session.targets };
    this.meta = null;
    let result: SessionResult = { recording, analysis, sessionId: null, saveError: null };
    if (recording.sampleCount > 0) {
      this.unsaved = this.saveInput(recording, analysis, meta);
      result = { ...result, ...(await this.trySave()) };
    }
    useLive.getState().setResult(result);
    return result;
  }

  /** Try saving the last stopped session again after a failure. */
  async retrySave(): Promise<SessionResult | null> {
    const last = useLive.getState().lastResult;
    if (!last || !this.unsaved) return last;
    const result = { ...last, ...(await this.trySave()) };
    useLive.getState().setResult(result);
    return result;
  }

  private async trySave(): Promise<Pick<SessionResult, 'sessionId' | 'saveError'>> {
    const input = this.unsaved;
    if (!input) return { sessionId: null, saveError: null };
    try {
      const sessionId = await this.save(input);
      this.unsaved = null;
      void protectStorage(); // there is data worth keeping now
      return { sessionId, saveError: null };
    } catch (err) {
      return {
        sessionId: null,
        saveError: `Could not save the session: ${err instanceof Error ? err.message : String(err)}`,
      };
    }
  }

  private saveInput(
    recording: SessionResult['recording'],
    analysis: SessionAnalysis,
    meta: RecordingMeta,
  ): SaveSessionInput {
    const conn = useConnection.getState();
    const kind = this.source?.kind ?? conn.source ?? 'demo';
    const deviceName = this.source?.deviceName ?? conn.deviceName;
    const cal = useSession.getState().calibration;
    // Calibration belongs to this session only if it was done on the same brace.
    const calibration: CalibrationInfo | null =
      cal && cal.source === kind && cal.deviceName === deviceName
        ? { at: cal.at, zeroDeg: cal.zeroDeg, bendPeakDeg: cal.bendPeakDeg, deviceName }
        : null;
    return {
      patientId: meta.patientId,
      source: kind,
      fw: conn.firmware,
      deviceName,
      calibration,
      targetsUsed: meta.targetsUsed,
      startedAt: recording.startedAt,
      endedAt: recording.endedAt,
      chunks: recording.chunks,
      strides: recording.strides,
      faults: recording.faults,
      markers: recording.markers,
      sampleCount: recording.sampleCount,
      summary: analysis.summary,
      gaitCycle: analysis.gaitCycle,
    };
  }

  /** "Mark event": remember the current moment. */
  mark(): number | null {
    const t = this.buffer.value('t', -1);
    if (!Number.isFinite(t)) return null;
    this.markers.push(t);
    this.recorder?.mark(t);
    return t;
  }

  /** New targets: kept in the session store, sent to the brace and to the analysis. */
  setTargets(targets: Targets): void {
    if (targets.cueMode !== CUE_MODE.OFF) this.lastCueMode = targets.cueMode;
    useSession.getState().setTargets(targets);
    this.source?.send(encodeSetTargets(targets)).catch((err: unknown) => {
      useConnection.getState().update({ lastError: String(err) });
    });
    if (this.worker) this.post({ type: 'targets', targets });
  }

  /** Cue on/off: switches cue mode between off and the last mode used. */
  setCueEnabled(on: boolean): void {
    const t = useSession.getState().targets;
    this.setTargets({ ...t, cueMode: on ? this.lastCueMode : CUE_MODE.OFF });
  }

  /** Re-zero: the brace averages the next 3 s as its standing zero (plan 5.3). */
  async calibrateStanding(): Promise<void> {
    await this.command(encodeCalibrateStanding());
  }

  /** Fire one vibration or audio cue on the brace. */
  async testCue(cue: CueType): Promise<void> {
    await this.command(encodeTestCue(cue));
  }

  /** Send the current targets to the brace again (Device page). */
  async resendTargets(): Promise<void> {
    await this.command(encodeSetTargets(useSession.getState().targets));
  }

  /** Demo only: walking, standing still (calibration) or a slow knee bend. */
  setDemoActivity(activity: Activity): void {
    if (this.source instanceof MockSource) this.source.setActivity(activity);
  }

  /** Demo only: switch the simulated gait from the next stride. */
  setDemoPattern(pattern: GaitPattern): void {
    if (this.source instanceof MockSource) this.source.setPattern(pattern);
  }

  /** Stop everything and the worker (tests, hot reload). */
  async dispose(): Promise<void> {
    await this.disconnect();
    this.worker?.terminate();
    this.worker = null;
  }

  private async command(bytes: Uint8Array): Promise<void> {
    if (!this.source) throw new Error('No brace connected');
    try {
      await this.source.send(bytes);
    } catch (err) {
      useConnection
        .getState()
        .update({ lastError: err instanceof Error ? err.message : String(err) });
      throw err;
    }
  }

  private onSample(s: Sample): void {
    this.buffer.push(s);
    if (this.recorder && useSession.getState().recording === 'recording') {
      this.pending.push(s);
      this.recorder.push(s);
    }
  }

  private onSourceState(state: ConnectionState, error?: string): void {
    const conn = useConnection.getState();
    // 'error' after connecting = the brace is gone after its reconnect tries. Keep the source
    // (and any recording) so the user can reconnect or stop.
    if (state === 'error') conn.update({ status: 'lost', lastError: error ?? 'Connection lost' });
    else conn.update({ status: state, ...(error ? { lastError: error } : {}) });
  }

  private tick(): void {
    this.flush();
    const now = Date.now();
    if (now - this.lastStatsAt >= STATS_MS && this.source) {
      this.lastStatsAt = now;
      const st = this.source.getStats();
      useConnection.getState().update({
        packetRateHz: st.rateHz,
        dropped: st.dropped,
        badPackets: st.badPackets,
        lastError: st.lastError,
      });
      this.trim();
    }
  }

  private flush(): void {
    if (!this.pending.length) return;
    this.post({ type: 'samples', samples: this.pending });
    this.pending = [];
  }

  /** Drop chart annotations older than the buffer. */
  private trim(): void {
    const oldest = this.buffer.value('t', 0);
    if (!Number.isFinite(oldest)) return;
    const cut = <T>(arr: T[], t: (x: T) => number) => {
      let i = 0;
      while (i < arr.length && t(arr[i]!) < oldest) i++;
      if (i) arr.splice(0, i);
    };
    cut(this.events, (e) => e.t);
    cut(this.faults, (f) => f.t);
    cut(this.markers, (m) => m);
  }

  private ensureWorker(): AnalysisWorkerLike {
    if (!this.worker) {
      this.worker = this.createWorker();
      onAnalysisMessage(this.worker, (msg) => this.onWorkerMessage(msg));
    }
    return this.worker;
  }

  private post(msg: AnalysisRequest): void {
    this.ensureWorker().postMessage(msg);
  }

  private request(build: (id: number) => AnalysisRequest): Promise<SessionAnalysis> {
    const id = this.nextRequestId++;
    return new Promise<SessionAnalysis>((resolve, reject) => {
      const timeout = setTimeout(() => {
        this.waiting.delete(id);
        reject(new Error('Analysis timed out'));
      }, REQUEST_TIMEOUT_MS);
      this.waiting.set(id, {
        resolve: (a) => {
          clearTimeout(timeout);
          resolve(a);
        },
        reject: (e) => {
          clearTimeout(timeout);
          reject(e);
        },
      });
      this.post(build(id));
    });
  }

  private onWorkerMessage(msg: AnalysisResponse): void {
    switch (msg.type) {
      case 'update':
        this.events.push(...msg.events);
        this.faults.push(...msg.faults);
        this.recorder?.addStrides(msg.strides);
        this.recorder?.addFaults(msg.faults);
        useLive.getState().applyUpdate(msg);
        break;
      case 'result':
        this.waiting.get(msg.id)?.resolve(msg.analysis);
        this.waiting.delete(msg.id);
        break;
      case 'error':
        if (msg.id !== undefined && this.waiting.has(msg.id)) {
          this.waiting.get(msg.id)!.reject(new Error(msg.message));
          this.waiting.delete(msg.id);
        } else {
          useConnection.getState().update({ lastError: `analysis: ${msg.message}` });
        }
        break;
    }
  }
}

/** The app's single live engine. */
export const liveHub = new LiveHub();
