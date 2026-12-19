import { expect, test } from '@playwright/test';
import { readFile } from 'node:fs/promises';

// Plan Section 8 E2E (Demo mode): connect demo → calibrate → live 20 s → stop → report shows
// strides → CSV downloads. Also: a patient's targets and the progress page.
test('demo session end to end: patient, calibrate, record 20 s, report, CSV, progress', async ({
  page,
}) => {
  test.setTimeout(120_000);

  // Patient with targets
  await page.goto('/patients');
  await page.getByRole('button', { name: 'New patient' }).first().click();
  const dialog = page.getByRole('dialog', { name: 'New patient' });
  await expect(dialog.getByLabel('Patient code')).toHaveValue('P-001');
  await dialog.getByLabel('Minimum peak swing flexion (°)').fill('45');
  await dialog.getByRole('button', { name: 'Add patient' }).click();
  await page.getByRole('button', { name: 'Select P-001' }).click();
  await expect(page.getByText(/P-001 selected/)).toBeVisible();

  // Connect demo and calibrate (in-app navigation keeps the selected patient)
  await page
    .getByRole('navigation', { name: 'Main' })
    .getByRole('link', { name: 'Live Session' })
    .click();
  await page.getByRole('button', { name: /try demo mode/i }).click();
  await page.getByRole('link', { name: 'Calibrate' }).click();
  const next = page.getByRole('button', { name: /next: stand still/i });
  await expect(next).toBeEnabled({ timeout: 10_000 });
  await next.click();
  await page.getByRole('button', { name: /start 3 s hold/i }).click();
  await expect(page.getByText(/Standing zero set/)).toBeVisible({ timeout: 10_000 });
  await page.getByRole('button', { name: /next: bend check/i }).click();
  await expect(page.getByText(/Pass: smooth bend/)).toBeVisible({ timeout: 15_000 });
  await page.getByRole('button', { name: /finish calibration/i }).click();
  await page.getByRole('link', { name: /start live session/i }).click();

  // Live 20 s
  await expect(page.getByRole('meter', { name: 'Knee angle' })).toBeVisible();
  await page.getByRole('button', { name: /^start$/i }).click();
  await page.waitForTimeout(20_000);
  await page.getByRole('button', { name: /^stop$/i }).click();

  // Report
  await expect(page.getByRole('heading', { level: 1, name: 'Session report · P-001' })).toBeVisible(
    { timeout: 15_000 },
  );
  await expect(page.getByText(/Calibrated · zero/)).toBeVisible();
  const strides = page
    .locator('p', { hasText: /^Strides$/ })
    .locator('xpath=following-sibling::p[1]');
  await expect(strides).toHaveText(/^[1-9]\d*$/);
  await expect(page.getByRole('img', { name: /Gait-cycle curve/ })).toBeVisible();
  await expect(page.locator('.recharts-surface').first()).toBeVisible();

  // CSV downloads
  const [stridesCsv] = await Promise.all([
    page.waitForEvent('download'),
    page.getByRole('button', { name: /Strides CSV/ }).click(),
  ]);
  expect(stridesCsv.suggestedFilename()).toMatch(/^kneecare-P-001-.*-strides\.csv$/);
  const text = await readFile((await stridesCsv.path())!, 'utf8');
  const rows = text.trim().split('\n');
  expect(rows[0]).toMatch(/^stride,t_start_s,/);
  expect(rows.length).toBeGreaterThan(10);

  const [rawCsv] = await Promise.all([
    page.waitForEvent('download'),
    page.getByRole('button', { name: /Raw samples CSV/ }).click(),
  ]);
  expect(rawCsv.suggestedFilename()).toMatch(/-samples\.csv$/);
  const raw = await readFile((await rawCsv.path())!, 'utf8');
  expect(raw.trim().split('\n').length).toBeGreaterThan(900); // ~20 s at 50 Hz

  // Progress lists the session
  await page.getByRole('link', { name: 'Progress of P-001' }).click();
  await expect(page.getByRole('heading', { level: 1, name: 'Progress · P-001' })).toBeVisible();
  await expect(page.getByRole('table').getByRole('row')).toHaveCount(2);
});
