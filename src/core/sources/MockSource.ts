import {
  PACKET_LENGTH,
  decodeCommand,
  encodePacket,
  encodeStatus,
  type CueType,
} from '@/core/protocol';
import { BaseSource } from './BaseSource';
import {
  GaitSimulator,
  type Activity,
  type GaitPattern,
  type GaitSimulatorOptions,
} from './gaitModel';

export interface MockSourceOptions extends GaitSimulatorOptions {
  /** Wall clock in ms (injectable for tests). */
  now?: () => number;
  /** Timer interval in ms (default 20). */
  tickMs?: number;
  deviceName?: string;
  firmware?: string;
}

/** Most samples generated in one tick (1 s at the current rate); stops a burst after a stall. */
const MAX_CATCH_UP_S = 1;

/**
 * Demo-mode brace. Behaves like the real device: connect, then START_STREAM starts 50 Hz
 * data, Status arrives at 1 Hz, and Control commands (calibrate, targets, rate) take effect.
 * Every sample goes through encodePacket → parsePacket, the same path as BLE.
 */
export class MockSource extends BaseSource {
  readonly kind = 'demo' as const;
  readonly simulator: GaitSimulator;

  private readonly tickMs: number;
  private readonly firmware: string;
  private readonly name: string;
  private timer: ReturnType<typeof setInterval> | null = null;
  private lastTick = 0;
  private carry = 0;
  private lastStatusAt = -Infinity;
  private readonly packet = new Uint8Array(PACKET_LENGTH);
  private readonly packetView = new DataView(this.packet.buffer);

  /** Last TEST_CUE received (for the Device page in demo mode). */
  lastTestCue: CueType | null = null;

  constructor(opts: MockSourceOptions = {}) {
    super(opts.now);
    this.simulator = new GaitSimulator(opts);
    this.tickMs = opts.tickMs ?? 20;
    this.firmware = opts.firmware ?? 'demo-1.0.0';
    this.name = opts.deviceName ?? 'SKO-Brace-DEMO';
  }

  async connect(): Promise<void> {
    if (this.state === 'connected') return;
    this.setState('connecting');
    await Promise.resolve();
    this._deviceName = this.name;
    this.seq.resync();
    this.setState('connected');
    this.sendStatus();
    this.timer = setInterval(() => this.tick(), this.tickMs);
  }

  async disconnect(): Promise<void> {
    if (this.timer !== null) clearInterval(this.timer);
    this.timer = null;
    this._streaming = false;
    this.setState('disconnected');
  }

  async send(command: Uint8Array): Promise<void> {
    if (this.state !== 'connected') throw new Error('Demo brace is not connected');
    const result = decodeCommand(command);
    if (!result.ok) throw new Error(`Invalid command (${result.error})`);
    const c = result.command;
    switch (c.type) {
      case 'START_STREAM':
        if (!this._streaming) {
          this._streaming = true;
          this.lastTick = this.now();
          this.carry = 0;
        }
        break;
      case 'STOP_STREAM':
        this._streaming = false;
        break;
      case 'CALIBRATE_STANDING':
        this.simulator.startCalibration();
        break;
      case 'SET_TARGETS': {
        const { type: _type, ...targets } = c;
        this.simulator.setTargets(targets);
        break;
      }
      case 'TEST_CUE':
        this.lastTestCue = c.cue;
        break;
      case 'SET_RATE':
        this.simulator.setRate(c.hz);
        this.sendStatus();
        break;
    }
  }

  /** Demo control: gait pattern from the next stride. */
  setPattern(pattern: GaitPattern): void {
    this.simulator.setPattern(pattern);
  }

  /** Demo control: walking, standing still (for calibration) or slow bend. */
  setActivity(activity: Activity): void {
    this.simulator.setActivity(activity);
  }

  private tick(): void {
    const now = this.now();
    if (this._streaming) {
      const rate = this.simulator.rateHz;
      const due = this.carry + ((now - this.lastTick) * rate) / 1000;
      let n = Math.floor(due);
      this.carry = due - n;
      const cap = rate * MAX_CATCH_UP_S;
      if (n > cap) {
        n = cap;
        this.carry = 0;
      }
      for (let i = 0; i < n; i++) {
        encodePacket(this.simulator.next(), this.packet);
        this.handlePacket(this.packetView);
      }
    }
    this.lastTick = now;
    if (now - this.lastStatusAt >= 1000) this.sendStatus();
  }

  private sendStatus(): void {
    this.lastStatusAt = this.now();
    const s = this.simulator;
    this.handleStatus(
      encodeStatus({
        firmware: this.firmware,
        battery: s.battery,
        calibrated: s.calibrated,
        rateHz: s.rateHz,
        errorCode: 0,
      }),
    );
  }
}
