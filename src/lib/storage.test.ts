import {
  getStorageStatus,
  isBackupDue,
  protectStorage,
  readLastBackup,
  writeLastBackup,
} from './storage';

const DAY = 24 * 3600 * 1000;

function mockStorage(value: Partial<StorageManager> | undefined) {
  Object.defineProperty(navigator, 'storage', { value, configurable: true });
}

afterEach(() => {
  mockStorage(undefined);
  localStorage.clear();
});

describe('storage protection', () => {
  it('reports nothing known when the browser has no storage manager', async () => {
    mockStorage(undefined);
    expect(await getStorageStatus()).toEqual({
      protected: null,
      usedBytes: null,
      quotaBytes: null,
    });
    expect(await protectStorage()).toBeNull();
  });

  it('asks once, and not again when already protected', async () => {
    let persisted = false;
    const persist = vi.fn(async () => (persisted = true));
    mockStorage({
      persisted: async () => persisted,
      persist,
      estimate: async () => ({ usage: 2_000_000, quota: 9_000_000 }),
    });
    expect((await getStorageStatus()).protected).toBe(false);
    expect(await protectStorage()).toBe(true);
    expect(await protectStorage()).toBe(true);
    expect(persist).toHaveBeenCalledOnce();
    expect(await getStorageStatus()).toEqual({
      protected: true,
      usedBytes: 2_000_000,
      quotaBytes: 9_000_000,
    });
  });

  it('survives a refusal and a browser that throws', async () => {
    mockStorage({ persisted: async () => false, persist: async () => false });
    expect(await protectStorage()).toBe(false);
    const fail = () => Promise.reject(new Error('blocked'));
    mockStorage({ persisted: fail, persist: fail, estimate: fail });
    expect(await protectStorage()).toBeNull();
    expect((await getStorageStatus()).protected).toBeNull();
  });
});

describe('backup reminder', () => {
  it('stores the date of the last backup and ignores damaged values', () => {
    expect(readLastBackup()).toBeNull();
    writeLastBackup(1234);
    expect(readLastBackup()).toBe(1234);
    localStorage.setItem('sko-last-backup', 'soon');
    expect(readLastBackup()).toBeNull();
  });

  it('is due only with walks missing from the backup', () => {
    const now = 100 * DAY;
    expect(isBackupDue(0, null, now)).toBe(false);
    expect(isBackupDue(0, now - 90 * DAY, now)).toBe(false);
    expect(isBackupDue(1, null, now)).toBe(true);
    expect(isBackupDue(1, now - 6 * DAY, now)).toBe(false);
    expect(isBackupDue(1, now - 7 * DAY, now)).toBe(true);
    expect(isBackupDue(5, now - DAY, now)).toBe(true);
  });
});
