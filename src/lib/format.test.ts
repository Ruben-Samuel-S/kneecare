import { isWebBluetoothSupported } from './browser';
import { formatElapsed, formatNumber, sideLabel, formatDateTime } from './format';

describe('format', () => {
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
