import { expect, test } from '@playwright/test';
import { readFile } from 'node:fs/promises';
import { seedData } from './helpers/seed';

test('backup: reminder on Home, export clears it, storage use shows in Settings', async ({
  page,
}) => {
  await page.goto('/');
  await seedData(page, { brace: true });
  await page.goto('/');
  await page.getByRole('link', { name: 'Back up in Settings' }).click();

  await expect(page.getByText(/^[\d.]+ [kMG]?B of [\d.]+ [MGT]B$/)).toBeVisible();
  // The real browser API answered, one way or the other.
  await expect(page.getByText(/^(Protected|Not protected)$/)).toBeVisible();
  await expect(page.getByText('1 brace session not backed up')).toBeVisible();

  const download = page.waitForEvent('download');
  await page.getByRole('button', { name: /Export all/ }).click();
  const backup = JSON.parse(await readFile(await (await download).path(), 'utf8'));
  expect(backup.sessions).toHaveLength(3);
  await expect(page.getByText('1 brace session not backed up')).toHaveCount(0);

  await page.goto('/');
  await expect(page.getByRole('table')).toBeVisible();
  await expect(page.getByRole('region', { name: 'Backup reminder' })).toHaveCount(0);
});
