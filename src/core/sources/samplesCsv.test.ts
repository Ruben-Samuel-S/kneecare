import { GaitSimulator } from './gaitModel';
import { SAMPLE_CSV_COLUMNS, parseSamplesCsv, samplesToCsv } from './samplesCsv';

describe('samplesToCsv / parseSamplesCsv', () => {
  it('round-trips samples (to export precision)', () => {
    const sim = new GaitSimulator({ calibrated: true });
    const samples = Array.from({ length: 100 }, () => sim.next());
    const csv = samplesToCsv(samples);
    expect(csv.split('\n')[0]).toBe(SAMPLE_CSV_COLUMNS.join(','));
    const r = parseSamplesCsv(csv);
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    expect(r.samples).toHaveLength(100);
    expect(r.warnings).toEqual([]);
    r.samples.forEach((s, i) => {
      const o = samples[i]!;
      expect(s.seq).toBe(o.seq);
      expect(s.t).toBe(o.t);
      expect(s.knee).toBeCloseTo(o.knee, 2);
      expect(s.gyro).toBeCloseTo(o.gyro, 1);
      expect(s.phase).toBe(o.phase);
      expect(s.events).toBe(o.events);
      expect(s.flags).toBe(o.flags);
    });
  });

  it('reads a Serial log: semicolons, seconds, thigh/shank only, comments', () => {
    const text = [
      '# ESP32 serial log',
      'Time (s);Thigh;Shank',
      '0.00;20.0;15.0',
      '0.01;20.5;14.0',
      '0.02;21.0;13.0',
      '',
    ].join('\r\n');
    const r = parseSamplesCsv(text);
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    expect(r.samples.map((s) => s.t)).toEqual([0, 10, 20]);
    expect(r.samples[1]!.knee).toBeCloseTo(6.5);
    expect(r.samples[1]!.gyro).toBeCloseTo(-100); // (13 − 15) / 0.02 s
    expect(r.samples[2]!.seq).toBe(2);
    expect(r.samples[0]!.battery).toBe(100);
    expect(r.warnings.some((w) => w.includes('derived'))).toBe(true);
  });

  it('skips bad rows, sorts by time, and clamps fields', () => {
    const text = 't_ms\tknee_deg\tphase\tbattery\n40\t3\t1\t50\n20\tabc\t1\t50\n0\t1\t7\t140\n';
    const r = parseSamplesCsv(text);
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    expect(r.skippedRows).toBe(1);
    expect(r.samples.map((s) => s.t)).toEqual([0, 40]);
    expect(r.samples[0]!.phase).toBe(0);
    expect(r.samples[0]!.battery).toBe(100);
    expect(r.warnings).toHaveLength(2);
  });

  it.each([
    ['', /empty/],
    ['1,2,3\n4,5,6', /header/],
    ['knee_deg\n5', /No time column/],
    ['t_ms,thigh_deg\n0,5', /No angle columns/],
    ['t_ms,knee_deg\n,\nx,y', /No valid data rows/],
  ])('reports a readable error for %j', (text, msg) => {
    const r = parseSamplesCsv(text);
    expect(r.ok).toBe(false);
    if (!r.ok) expect(r.error).toMatch(msg);
  });
});
