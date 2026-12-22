import { isWebBluetoothSupported } from './browser';
import { formatBytes, formatElapsed, formatNumber, sideLabel, formatDateTime } from './format';

describe('format', () => {
  it('sizes', () => {
    expect(formatBytes(0)).toBe('0 B');
    expect(formatBytes(1500)).toBe('1.5 kB');
    expect(formatBytes(9_960_000)).toBe('10 MB');
    expect(formatBytes(999_600)).toBe('1.0 MB');
    expect(formatBytes(120e9)).toBe('120 GB');
  });

  it('elapsed time', () => {
    expect(formatElapsed(0)).toBe('00:00');
    expect(formatElapsed(392_400)).toBe('06:32');
    expect(formatElapsed(3_723_000)).toBe('1:02:03');
    expect(formatElapsed(-5)).toBe('00:00');
  });

  it('numbers', () => {
    expect(formatNumber(61.27, 1)).toBe('61.3');
    expect(formatNumber(1234)).toBe('1,234');
    expect(formatNumber(null)).toBe('—');
    expect(formatNumber(NaN)).toBe('—');
  });

  it('dates and sides', () => {
    expect(formatDateTime(Date.UTC(2026, 11, 8, 9, 5))).toMatch(/Dec 2026/);
    expect(sideLabel('L')).toBe('Left leg');
    expect(sideLabel('R')).toBe('Right leg');
  });
});

describe('isWebBluetoothSupported', () => {
  it('needs navigator.bluetooth', () => {
    expect(isWebBluetoothSupported({} as Navigator)).toBe(false);
    expect(isWebBluetoothSupported({ bluetooth: {} } as unknown as Navigator)).toBe(true);
    expect(isWebBluetoothSupported(undefined)).toBe(false);
  });
});
