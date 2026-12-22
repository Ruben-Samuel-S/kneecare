import { CUE_MODE, type CueMode } from '@/core/protocol/constants';

/** Elapsed time as mm:ss, or h:mm:ss from one hour. */
export function formatElapsed(ms: number): string {
  const total = Math.max(0, Math.floor(ms / 1000));
  const h = Math.floor(total / 3600);
  const m = Math.floor((total % 3600) / 60);
  const s = total % 60;
  const mmss = `${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`;
  return h > 0 ? `${h}:${mmss}` : mmss;
}

/** A number with fixed decimals, or an em dash when missing. */
export function formatNumber(value: number | null | undefined, decimals = 0): string {
  if (value === null || value === undefined || !Number.isFinite(value)) return '—';
  return value.toLocaleString('en-GB', {
    minimumFractionDigits: decimals,
    maximumFractionDigits: decimals,
  });
}

/** "08 Dec 2026, 14:05" in the user's time zone. */
export function formatDateTime(epochMs: number): string {
  return new Date(epochMs).toLocaleString('en-GB', {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  });
}

/** "1.4 MB": decimal units, as browsers and phones show them. */
export function formatBytes(bytes: number): string {
  const units = ['B', 'kB', 'MB', 'GB', 'TB'];
  let value = Math.max(0, bytes);
  let i = 0;
  while (value >= 999.5 && i < units.length - 1) {
    value /= 1000;
    i++;
  }
  return `${formatNumber(value, i > 0 && value < 9.95 ? 1 : 0)} ${units[i]}`;
}

export function sideLabel(side: 'L' | 'R'): string {
  return side === 'L' ? 'Left leg' : 'Right leg';
}

export const CUE_LABEL: Record<CueMode, string> = {
  [CUE_MODE.OFF]: 'Off',
  [CUE_MODE.VIBRATION]: 'Vibration',
  [CUE_MODE.AUDIO]: 'Audio',
  [CUE_MODE.BOTH]: 'Both',
};
