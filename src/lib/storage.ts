/**
 * Where the browser stands on keeping this site's data (IndexedDB). By default it may delete
 * the data when the disk runs low; "persistent" storage goes only when the user clears it.
 */

const manager = (): StorageManager | undefined => globalThis.navigator?.storage;

export interface StorageStatus {
  /** true: kept until the user clears it. null: the browser can't say. */
  protected: boolean | null;
  /** Everything this site stores, the offline copy of the app included. null: unknown. */
  usedBytes: number | null;
  /** Most the browser lets this site store. */
  quotaBytes: number | null;
}

export async function getStorageStatus(): Promise<StorageStatus> {
  const s = manager();
  const [persisted, estimate] = await Promise.all([
    s?.persisted?.().catch(() => null),
    s?.estimate?.().catch(() => null),
  ]);
  return {
    protected: persisted ?? null,
    usedBytes: estimate?.usage ?? null,
    quotaBytes: estimate?.quota ?? null,
  };
}

/**
 * Ask the browser to keep the data. Chrome and Edge decide silently (installed, bookmarked or
 * often-used sites get a yes), Firefox asks the user. Safe to call again; never throws.
 */
export async function protectStorage(): Promise<boolean | null> {
  const s = manager();
  if (!s?.persist) return null;
  try {
    return (await s.persisted()) || (await s.persist());
  } catch {
    return null;
  }
}

const LAST_BACKUP_KEY = 'sko-last-backup';

/** When the last backup file was made on this device (epoch ms), or null. */
export function readLastBackup(): number | null {
  try {
    const at = Number(localStorage.getItem(LAST_BACKUP_KEY));
    return Number.isFinite(at) && at > 0 ? at : null;
  } catch {
    return null; // storage blocked
  }
}

export function writeLastBackup(at: number): void {
  try {
    localStorage.setItem(LAST_BACKUP_KEY, String(at));
  } catch {
    // storage blocked: the date is known for this visit only
  }
}

const BACKUP_MAX_AGE_MS = 7 * 24 * 3600 * 1000;
const BACKUP_MAX_SESSIONS = 5;

/** Remind when walks have no backup and the last one is missing, a week old or 5 walks behind. */
export function isBackupDue(
  sessionsSince: number,
  lastBackupAt: number | null,
  now = Date.now(),
): boolean {
  if (sessionsSince === 0) return false;
  return (
    lastBackupAt === null ||
    now - lastBackupAt >= BACKUP_MAX_AGE_MS ||
    sessionsSince >= BACKUP_MAX_SESSIONS
  );
}
