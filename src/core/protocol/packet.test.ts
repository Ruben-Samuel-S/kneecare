import { vectors } from '@/test/protocolVectors';
import { EVENT, FLAG, PACKET_LENGTH, PHASE } from './constants';
import { bytesToHex, hexToBytes } from './hex';
import {
  decodeEvents,
  decodeFlags,
  encodePacket,
  hasBit,
  parsePacket,
  parsePacketBytes,
} from './packet';
import type { Sample } from './types';

const bytes = (hex: string): Uint8Array => {
  const b = hexToBytes(hex);
  if (!b) throw new Error(`bad hex in vectors: ${hex}`);
  return b;
};

describe('parsePacket: valid test vectors', () => {
  it('has at least the 6 cases required by plan 5.5', () => {
    const names = vectors.packets.map((p) => p.name);
    for (const required of [
      'normal_stance',
      'swing_peak',
      'hyperextension',
      'imu_error',
      'fsr_fitted',
      'seq_wrap',
    ]) {
      expect(names).toContain(required);
    }
  });

  it.each(vectors.packets)('$name', ({ hex, decoded }) => {
    const result = parsePacketBytes(bytes(hex));
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    const s = result.sample;
    expect(s.seq).toBe(decoded.seq);
    expect(s.t).toBe(decoded.t);
    expect(s.knee).toBeCloseTo(decoded.knee, 3);
    expect(s.thigh).toBeCloseTo(decoded.thigh, 3);
    expect(s.shank).toBeCloseTo(decoded.shank, 3);
    expect(s.gyro).toBeCloseTo(decoded.gyro, 3);
    expect(s.phase).toBe(decoded.phase);
    expect(s.events).toBe(decoded.events);
    expect(s.flags).toBe(decoded.flags);
    expect(s.fsrHeel).toBe(decoded.fsrHeel);
    expect(s.fsrFore).toBe(decoded.fsrFore);
    expect(s.battery).toBe(decoded.battery);
    expect(decodeEvents(s.events)).toEqual(decoded.eventBits);
    expect(decodeFlags(s.flags)).toEqual(decoded.flagBits);
  });
});

describe('parsePacket: invalid test vectors', () => {
  it.each(vectors.invalidPackets)('$name → $error', ({ hex, error }) => {
    expect(parsePacketBytes(bytes(hex))).toEqual({ ok: false, error });
  });
});

describe('encodePacket', () => {
  // Reserved bits are masked on encode, so that vector does not round-trip byte for byte.
  const roundTrip = vectors.packets.filter((p) => p.name !== 'reserved_bits_ignored');

  it.each(roundTrip)('$name encodes to the vector bytes', ({ hex, decoded }) => {
    const sample: Sample = { ...decoded };
    expect(bytesToHex(encodePacket(sample))).toBe(hex);
  });

  it('masks reserved bits instead of sending them', () => {
    const v = vectors.packets.find((p) => p.name === 'reserved_bits_ignored')!;
    const out = encodePacket({ ...v.decoded, events: 0xf1, flags: 0xf1 });
    expect(out[15]).toBe(0x01); // events: bits 4–7 reserved
    expect(out[18]).toBe(0x11); // flags: bit 4 (cue enabled) is defined, bits 5–7 reserved
  });

  it('rounds to the nearest 0.01° and clamps to the field range', () => {
    const base = vectors.packets[0]!.decoded;
    const out = encodePacket({
      ...base,
      knee: 12.345, // → 1235 (round half away from zero for positives)
      thigh: 999, // clamps to 327.67
      shank: -999, // clamps to -327.68
      gyro: -12.36, // → -124
      fsrHeel: 300,
      fsrFore: -5,
      battery: 150,
    });
    const v = new DataView(out.buffer);
    expect(v.getInt16(6, true)).toBe(1235);
    expect(v.getInt16(8, true)).toBe(32767);
    expect(v.getInt16(10, true)).toBe(-32768);
    expect(v.getInt16(12, true)).toBe(-124);
    expect(out[16]).toBe(255);
    expect(out[17]).toBe(0);
    expect(out[19]).toBe(100);
  });

  it('writes into a caller-supplied buffer without allocating', () => {
    const target = new Uint8Array(PACKET_LENGTH);
    const out = encodePacket(vectors.packets[0]!.decoded, target);
    expect(out).toBe(target);
  });
});

describe('parsePacket robustness', () => {
  it('reads correctly from a DataView with a non-zero byte offset', () => {
    const v = vectors.packets[0]!;
    const big = new Uint8Array(64);
    big.set(bytes(v.hex), 7);
    const r = parsePacket(new DataView(big.buffer, 7, PACKET_LENGTH));
    expect(r.ok && r.sample.seq).toBe(v.decoded.seq);
  });

  it('never throws on random input', () => {
    let seed = 42;
    const rand = () => (seed = (seed * 1103515245 + 12345) & 0x7fffffff) / 0x7fffffff;
    for (let i = 0; i < 2000; i++) {
      const len = Math.floor(rand() * 40);
      const b = new Uint8Array(len).map(() => Math.floor(rand() * 256));
      expect(() => parsePacketBytes(b)).not.toThrow();
    }
  });
});

describe('bit helpers', () => {
  it('hasBit checks event and flag masks', () => {
    expect(hasBit(EVENT.HEEL_STRIKE | EVENT.STIFF_KNEE_CUE, EVENT.STIFF_KNEE_CUE)).toBe(true);
    expect(hasBit(FLAG.CALIBRATED, FLAG.CUE_ENABLED)).toBe(false);
    expect(PHASE.SWING).toBe(2);
  });
});

describe('hex helpers', () => {
  it('parses spaced and compact hex, rejects malformed input', () => {
    expect(Array.from(hexToBytes('e8 03')!)).toEqual([0xe8, 0x03]);
    expect(Array.from(hexToBytes('E803')!)).toEqual([0xe8, 0x03]);
    expect(hexToBytes('e8 0')).toBeNull();
    expect(hexToBytes('zz')).toBeNull();
    expect(bytesToHex(Uint8Array.of(1, 255))).toBe('01 ff');
  });
});
