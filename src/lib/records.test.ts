import type { StrideMetrics } from '@/core/analysis';
import { base64ToBuffer, bufferToBase64 } from './base64';
import { STRIDE_CSV_COLUMNS, csvField, sessionFileStem, stridesToCsv, toCsv } from './csv';
import { compareTrend } from './trend';

const stride = (over: Partial<StrideMetrics> = {}): StrideMetrics => ({
  idx: 0,
  tStart: 2000,
  tEnd: 3100,
  toeOffT: 2660,
  strideTimeS: 1.1,
  cadence: 109.0909,
  peakSwingDeg: 58.456,
  minStanceDeg: 1.234,
  romDeg: 57.2,
  stancePct: 60,
  swingPct: 40,
  valid: true,
  faults: [],
  ...over,
});

describe('csv', () => {
  it('quotes only fields that need it and blanks missing numbers', () => {
    expect(csvField('plain')).toBe('plain');
    expect(csvField('a,b')).toBe('"a,b"');
    expect(csvField('say "hi"')).toBe('"say ""hi"""');
    expect(csvField(null)).toBe('');
    expect(csvField(NaN)).toBe('');
    expect(csvField(true)).toBe('true');
    expect(toCsv(['a', 'b'], [[1, 'x\ny']])).toBe('a,b\n1,"x\ny"\n');
  });

  it('writes strides with times from the first sample', () => {
    const text = stridesToCsv(
      [
        stride(),
        stride({ idx: 1, valid: false, faults: ['stiff-knee', 'hyperextension'], stancePct: null }),
      ],
      1000,
    );
    const lines = text.trim().split('\n');
    expect(lines[0]).toBe(STRIDE_CSV_COLUMNS.join(','));
    expect(lines[1]).toBe('1,1,2.1,1.1,109.1,58.46,1.23,57.2,60,40,1,');
    expect(lines[2]).toMatch(/^2,.*,,40,0,stiff-knee hyperextension$/);
  });

  it('builds a file name stem without a patient name', () => {
    const t = new Date(2026, 11, 9, 14, 5).getTime();
    expect(sessionFileStem('P-001', t)).toBe('kneecare-P-001-2026-12-09-1405');
    expect(sessionFileStem(null, t)).toBe('kneecare-no-patient-2026-12-09-1405');
  });
});

describe('compareTrend', () => {
  it('reports direction, signed change and whether it is good', () => {
    expect(compareTrend(52.4, 48.1, { unit: '°', decimals: 1, better: 'up' })).toEqual({
      direction: 'up',
      text: '+4.3° vs last session',
      good: true,
    });
    expect(
      compareTrend(10, 25, { unit: ' pts', better: 'down', against: 'first session' }),
    ).toEqual({
      direction: 'down',
      text: '−15 pts vs first session',
      good: true,
    });
    expect(compareTrend(98, 92)).toEqual({ direction: 'up', text: '+6 vs last session' });
  });

  it('treats tiny changes as flat and missing values as no trend', () => {
    expect(compareTrend(40.2, 40)).toEqual({
      direction: 'flat',
      text: 'No change vs last session',
    });
    expect(compareTrend(null, 4)).toBeUndefined();
    expect(compareTrend(4, undefined)).toBeUndefined();
    expect(compareTrend(NaN, 4)).toBeUndefined();
  });
});

describe('base64', () => {
  it('round-trips binary data, including large buffers', () => {
    const bytes = new Uint8Array(100_000).map((_, i) => (i * 37) % 256);
    const back = new Uint8Array(base64ToBuffer(bufferToBase64(bytes.buffer)));
    expect(back).toEqual(bytes);
    expect(bufferToBase64(new Uint8Array([0xff, 0, 1]).buffer)).toBe('/wAB');
    expect(() => base64ToBuffer('%%%')).toThrow();
  });
});
