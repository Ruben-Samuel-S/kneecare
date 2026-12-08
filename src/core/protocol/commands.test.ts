import { vectors } from '@/test/protocolVectors';
import {
  DEFAULT_TARGETS,
  decodeCommand,
  encodeCalibrateStanding,
  encodeSetRate,
  encodeSetTargets,
  encodeStartStream,
  encodeStopStream,
  encodeTestCue,
  type Command,
} from './commands';
import type { CueMode, CueType, SampleRate } from './constants';
import { bytesToHex, hexToBytes } from './hex';

function encode(c: Command): Uint8Array {
  switch (c.type) {
    case 'START_STREAM':
      return encodeStartStream();
    case 'STOP_STREAM':
      return encodeStopStream();
    case 'CALIBRATE_STANDING':
      return encodeCalibrateStanding();
    case 'SET_TARGETS':
      return encodeSetTargets(c);
    case 'TEST_CUE':
      return encodeTestCue(c.cue);
    case 'SET_RATE':
      return encodeSetRate(c.hz);
  }
}

describe('command vectors', () => {
  it('cover every opcode', () => {
    const types = new Set(vectors.commands.map((c) => c.decoded.type));
    expect(types).toEqual(
      new Set([
        'START_STREAM',
        'STOP_STREAM',
        'CALIBRATE_STANDING',
        'SET_TARGETS',
        'TEST_CUE',
        'SET_RATE',
      ]),
    );
  });

  it.each(vectors.commands)('$name encodes and decodes', ({ hex, decoded }) => {
    const command = decoded as unknown as Command;
    expect(bytesToHex(encode(command))).toBe(hex);
    expect(decodeCommand(hexToBytes(hex)!)).toEqual({ ok: true, command });
  });

  it.each(vectors.invalidCommands)('$name → $error', ({ hex, error }) => {
    expect(decodeCommand(hexToBytes(hex)!)).toEqual({ ok: false, error });
  });
});

describe('encoders reject values outside the protocol limits', () => {
  it.each([
    { swingMinDeg: 19.9 },
    { swingMinDeg: 70.1 },
    { hyperLimitDeg: -10.5 },
    { hyperLimitDeg: 5.5 },
    { intensity: 0 },
    { intensity: 4 },
    { intensity: 1.5 },
    { cueMode: 4 as CueMode },
    { swingMinDeg: Number.NaN },
  ])('SET_TARGETS %o', (patch) => {
    expect(() => encodeSetTargets({ ...DEFAULT_TARGETS, ...patch })).toThrow(RangeError);
  });

  it('TEST_CUE and SET_RATE', () => {
    expect(() => encodeTestCue(3 as CueType)).toThrow(RangeError);
    expect(() => encodeSetRate(60 as SampleRate)).toThrow(RangeError);
  });

  it('accepts the limits themselves', () => {
    expect(() =>
      encodeSetTargets({ swingMinDeg: 20, hyperLimitDeg: -10, cueMode: 0, intensity: 1 }),
    ).not.toThrow();
    expect(() =>
      encodeSetTargets({ swingMinDeg: 70, hyperLimitDeg: 5, cueMode: 3, intensity: 3 }),
    ).not.toThrow();
  });
});

describe('decodeCommand', () => {
  it('rejects SET_TARGETS values outside the limits', () => {
    const bytes = encodeSetTargets(DEFAULT_TARGETS);
    new DataView(bytes.buffer).setInt16(1, 9000, true); // 90°
    expect(decodeCommand(bytes)).toEqual({ ok: false, error: 'value' });
  });

  it('rejects a wrong length for single-byte commands', () => {
    expect(decodeCommand(Uint8Array.of(0x01, 0x00))).toEqual({ ok: false, error: 'length' });
  });

  it('reads from a subarray with an offset', () => {
    const big = new Uint8Array(10);
    big.set(encodeSetRate(100), 4);
    expect(decodeCommand(big.subarray(4, 6))).toEqual({
      ok: true,
      command: { type: 'SET_RATE', hz: 100 },
    });
  });
});
