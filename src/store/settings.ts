import { create } from 'zustand';
import { readLastBackup, writeLastBackup } from '@/lib/storage';
import { applyTheme, getInitialTheme, type Theme } from '@/lib/theme';

interface SettingsState {
  theme: Theme;
  setTheme: (theme: Theme) => void;
  toggleTheme: () => void;
  /** When the last backup file was made on this device (epoch ms), or null. */
  lastBackupAt: number | null;
  setLastBackup: (at: number) => void;
}

/** App settings kept in localStorage (plan Section 7). Theme is applied to <html> on change. */
export const useSettings = create<SettingsState>()((set, get) => ({
  theme: getInitialTheme(),
  setTheme: (theme) => {
    applyTheme(theme);
    set({ theme });
  },
  toggleTheme: () => get().setTheme(get().theme === 'dark' ? 'light' : 'dark'),
  lastBackupAt: readLastBackup(),
  setLastBackup: (lastBackupAt) => {
    writeLastBackup(lastBackupAt);
    set({ lastBackupAt });
  },
}));
