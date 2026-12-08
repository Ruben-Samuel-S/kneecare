import { vectors } from '@/test/protocolVectors';
import { encodeStatus, parseStatus } from './status';

describe('parseStatus: vectors', () => {
  it.each(vectors.status)('$name', ({ json, decoded }) => {
    expect(parseStatus(json)).toEqual({ ok: true, status: decoded });
    expect(parseStatus(new TextEncoder().encode(json))).toEqual({ ok: true, status: decoded });
  });

  it.each(vectors.invalidStatus)('$name → $error', ({ json, error }) => {
    expect(parseStatus(json)).toEqual({ ok: false, error });
  });
});

describe('parseStatus', () => {
  it('accepts a DataView and ignores unknown keys', () => {
    const bytes = new TextEncoder().encode(
      '{"fw":"1.1.0","bat":50,"cal":0,"hz":100,"err":0,"temp":31}',
    );
    const r = parseStatus(new DataView(bytes.buffer));
    expect(r.ok && r.status.rateHz).toBe(100);
  });

  it('rejects more than 100 bytes', () => {
    const long = new TextEncoder().encode(`{"fw":"${'x'.repeat(120)}"}`);
    expect(parseStatus(long)).toEqual({ ok: false, error: 'length' });
  });
});

describe('encodeStatus', () => {
  it('round-trips through parseStatus', () => {
    const status = vectors.status[0]!.decoded;
    const bytes = encodeStatus(status);
    expect(new TextDecoder().decode(bytes)).toBe(vectors.status[0]!.json);
    expect(parseStatus(bytes)).toEqual({ ok: true, status });
  });

  it('refuses to exceed 100 bytes', () => {
    expect(() =>
      encodeStatus({
        firmware: 'v'.repeat(90),
        battery: 1,
        calibrated: true,
        rateHz: 50,
        errorCode: 0,
      }),
    ).toThrow(RangeError);
  });
});
