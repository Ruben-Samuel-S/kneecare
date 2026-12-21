import { expect, test } from '@playwright/test';
import { readFile } from 'node:fs/promises';

// Record a short demo session, use its own raw export minus 2° as the "video" reference:
// the validation tool must find offset 0 and MAE 2.0, save the run and export the results.
test('validation: import a reference, MAE, save run, results CSV', async ({ page }) => {
  test.setTimeout(120_000);
  await page.goto('/session/live');
  await page.getByRole('button', { name: /try demo mode/i }).click();
  await page.getByRole('button', { name: /^start$/i }).click();
  await page.waitForTimeout(10_000);
  await page.getByRole('button', { name: /^stop$/i }).click();

  const [raw] = await Promise.all([
    page.waitForEvent('download'),
    page.getByRole('button', { name: /Raw samples CSV/ }).click({ timeout: 15_000 }),
  ]);
  const rows = (await readFile((await raw.path())!, 'utf8')).trim().split('\n');
  const cols = rows[0]!.split(',');
  const [t, knee] = [cols.indexOf('t_ms'), cols.indexOf('knee_deg')];
  const reference = rows.slice(1).map((row) => {
    const c = row.split(',');
    return `${c[t]},${(Number(c[knee]) - 2).toFixed(2)}`;
  });

  await page.getByRole('link', { name: 'Validate this session' }).click();
  await page.getByLabel('Reference CSV file').setInputFiles({
    name: 'walk.csv',
    mimeType: 'text/csv',
    buffer: Buffer.from(['time_ms,angle', ...reference].join('\n')),
  });

  await expect(page.getByText(/Auto-aligned/)).toBeVisible();
  await expect(page.getByLabel('Offset (ms)')).toHaveValue('0');
  const mae = page.locator('p', { hasText: /^MAE$/ }).locator('xpath=following-sibling::p[1]');
  await expect(mae).toHaveText('2.0°');

  await page.getByRole('button', { name: 'Save run' }).click();
  await expect(page.getByText('Validation run saved on this device')).toBeVisible();
  await expect(page.getByRole('row', { name: /Kinovea.*2\.0°/ })).toBeVisible();

  const [csv] = await Promise.all([
    page.waitForEvent('download'),
    page.getByRole('button', { name: 'Export results CSV' }).click(),
  ]);
  expect(csv.suggestedFilename()).toMatch(/-validation\.csv$/);
  const text = await readFile((await csv.path())!, 'utf8');
  expect(text).toContain('# mae_deg: 2\n');
  expect(text).toContain('t_reference_s,t_brace_s,brace_deg,reference_deg,error_deg');
});
