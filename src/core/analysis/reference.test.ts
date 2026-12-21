import {
  parseManualRows,
  parseReferenceCsv,
  parseTimecode,
  referenceSeries,
  type ReferenceCsvResult,
} from './reference';

const ok = (r: ReferenceCsvResult) => {
  if (!r.ok) throw new Error(r.error);
  return r;
};

describe('parseReferenceCsv', () => {
  it('reads time in ms from the header', () => {
    const r = ok(parseReferenceCsv('Time (ms),Angle\n0,5\n33,7.5\n66,10\n'));
    expect(r.points).toEqual([
      { t: 0, angle: 5 },
      { t: 33, angle: 7.5 },
      { t: 66, angle: 10 },
    ]);
    expect(r).toMatchObject({ unit: 'ms', guessed: false, convention: 'flexion', warnings: [] });
  });

  it('reads semicolon files with decimal commas, quotes and a BOM', () => {
    const r = ok(
      parseReferenceCsv('\uFEFF"Time (s)";"Knee angle"\r\n0,00;175,5\r\n0,04;170,25\r\n'),
    );
    expect(r.points).toEqual([
      { t: 0, angle: 175.5 },
      { t: 40, angle: 170.25 },
    ]);
    expect(r).toMatchObject({ unit: 's', guessed: false, convention: 'included' });
  });

  it('guesses the unit from the spacing, and the user can override it', () => {
    expect(ok(parseReferenceCsv('0,5\n0.033,6\n0.066,7')).points[1]!.t).toBeCloseTo(33);
    expect(ok(parseReferenceCsv('0,5\n33,6\n66,7'))).toMatchObject({ unit: 'ms', guessed: true });
    const sparse = ok(parseReferenceCsv('time,angle\n0,5\n5,30\n10,60', 's'));
    expect(sparse).toMatchObject({ unit: 's', guessed: false });
    expect(sparse.points[2]!.t).toBe(10_000);
  });

  it('reads time codes', () => {
    const r = ok(parseReferenceCsv('Time;Angle 1\n0:00:01:50;10\n0:00:02:00;12'));
    expect(r.unit).toBe('timecode');
    expect(r.points.map((p) => p.t)).toEqual([1500, 2000]);
    expect(parseTimecode('1:02.250')).toBe(62_250);
    expect(parseTimecode('-0:01.5')).toBe(-1500);
    expect(parseTimecode('12')).toBeNaN();
  });

  it('picks the knee column of a raw brace export and skips title lines', () => {
    const r = ok(
      parseReferenceCsv('Kinovea export\nseq,t_ms,knee_deg,thigh_deg\n0,1000,10,15\n1,1020,11,16'),
    );
    expect(r.points).toEqual([
      { t: 1000, angle: 10 },
      { t: 1020, angle: 11 },
    ]);
  });

  it('sorts, skips bad and duplicate rows, and says so', () => {
    const r = ok(parseReferenceCsv('time_ms,angle\n40,8\n0,5\n20,x\n20,900\n40,9\n60,10'));
    expect(r.points.map((p) => p.t)).toEqual([0, 40, 60]);
    expect(r.skippedRows).toBe(3);
    expect(r.warnings).toEqual(['3 rows skipped (not usable).']);
    expect(ok(parseReferenceCsv('a,b,c\n0,5,1\n1,6,1')).warnings[0]).toMatch(/using column 2/);
  });

  it('explains files it cannot use', () => {
    const error = (text: string) => {
      const r = parseReferenceCsv(text);
      return r.ok ? null : r.error;
    };
    expect(error('')).toMatch(/empty/);
    expect(error('hello\nworld')).toMatch(/two columns/);
    expect(error('time,angle\n0,5')).toMatch(/Fewer than two/);
    expect(error('time,angle\n1,5\n1,6')).toMatch(/same time/);
  });
});

describe('parseManualRows', () => {
  it('keeps valid rows in time order, ignores empty ones and reports the rest', () => {
    const { points, errors } = parseManualRows([
      { time: '4,5', angle: '60' },
      { time: ' 2 ', angle: '30.5' },
      { time: '', angle: ' ' },
      { time: '-1', angle: '200' },
      { time: 'abc', angle: '' },
      { time: '2.0', angle: '10' },
    ]);
    expect(points).toEqual([
      { t: 2000, angle: 30.5 },
      { t: 4500, angle: 60 },
    ]);
    expect(errors).toEqual([
      null,
      null,
      null,
      { time: 'Time starts at 0 s', angle: 'Angle must be 160° or less' },
      { time: 'Enter a number', angle: 'Enter an angle' },
      { time: 'This time is already in the table' },
    ]);
  });
});

describe('referenceSeries', () => {
  it('converts the included angle to flexion and can restart the clock', () => {
    const points = [
      { t: 500, angle: 180 },
      { t: 600, angle: 120 },
    ];
    expect(referenceSeries(points, { convention: 'included', fromZero: true })).toEqual({
      t: [0, 100],
      y: [0, 60],
    });
    expect(referenceSeries(points)).toEqual({ t: [500, 600], y: [180, 120] });
    expect(referenceSeries([], { fromZero: true })).toEqual({ t: [], y: [] });
  });
});
