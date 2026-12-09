import { expect, test } from '@playwright/test';

test('home loads, theme toggles and the skip link is first in tab order', async ({ page }) => {
  await page.goto('/');
  await expect(page.getByRole('heading', { level: 1, name: /walk smarter/i })).toBeVisible();

  await page.keyboard.press('Tab');
  await expect(page.getByRole('link', { name: 'Skip to main content' })).toBeFocused();

  await page.getByRole('button', { name: /switch to dark mode/i }).click();
  await expect(page.locator('html')).toHaveClass(/dark/);
});

test('every sidebar section opens its page', async ({ page }) => {
  await page.goto('/');
  const nav = page.getByRole('navigation', { name: 'Main' });
  const pages = [
    ['Patients', 'Patients'],
    ['Live Session', 'Live session'],
    ['Progress', 'Rehabilitation progress'],
    ['Validate', 'Validation'],
    ['Device', 'Device & diagnostics'],
    ['Settings', 'Settings'],
  ] as const;
  for (const [link, heading] of pages) {
    await nav.getByRole('link', { name: link }).click();
    await expect(page.getByRole('heading', { level: 1, name: heading })).toBeVisible();
    await expect(nav.getByRole('link', { name: link })).toHaveAttribute('aria-current', 'page');
  }
});

test('demo mode shows in the status bar and opens the live screen', async ({ page }) => {
  await page.goto('/');
  await page
    .getByRole('button', { name: /try demo mode/i })
    .first()
    .click();
  await expect(page).toHaveURL(/\/session\/live$/);
  const bar = page.getByRole('banner', { name: 'Session status' });
  await expect(bar.getByText('Demo mode')).toBeVisible();
  await expect(bar.getByText(/^\d+%$/)).toBeVisible();
});

test('live session: record with Space, strides and chart update, Stop shows the summary', async ({
  page,
}) => {
  await page.goto('/session/live');
  await page.getByRole('button', { name: /try demo mode/i }).click();
  await expect(page.getByRole('meter', { name: 'Knee angle' })).toHaveAttribute(
    'aria-valuenow',
    /-?\d+/,
  );
  await expect(page.locator('.uplot canvas').first()).toBeVisible();

  await page.keyboard.press('Space');
  const bar = page.getByRole('banner', { name: 'Session status' });
  await expect(bar.getByRole('status', { name: 'Recording' })).toBeVisible();
  const strides = page
    .locator('p', { hasText: /^Strides$/ })
    .locator('xpath=following-sibling::p[1]');
  await expect(strides).toHaveText(/^[1-9]\d*$/, { timeout: 10_000 });
  await page.getByRole('button', { name: /mark event/i }).click();

  await page.getByRole('button', { name: /^stop$/i }).click();
  const summary = page.getByRole('heading', { name: 'Session recorded' });
  await expect(summary).toBeVisible();
  await expect(page.getByText(/samples · [1-9] × 10 s chunks/)).toBeVisible();
});

test('tablet width collapses the sidebar to icons', async ({ page }) => {
  await page.setViewportSize({ width: 768, height: 1024 });
  await page.goto('/');
  const nav = page.getByRole('navigation', { name: 'Main' });
  expect((await nav.boundingBox())!.width).toBeLessThan(100); // icon rail; links keep their names
  await nav.getByRole('link', { name: 'Patients' }).click();
  await expect(page.getByRole('heading', { level: 1, name: 'Patients' })).toBeVisible();
});

test('calibration wizard: sensor check, 3 s stand still, bend check (demo brace)', async ({
  page,
}) => {
  test.setTimeout(60_000);
  await page.goto('/calibrate');
  await page.getByRole('button', { name: /try demo mode/i }).click();

  await expect(page.getByText('Step 1 of 3 · Sensor check')).toBeVisible();
  const next = page.getByRole('button', { name: /next: stand still/i });
  await expect(next).toBeEnabled({ timeout: 10_000 });
  await next.click();

  await page.getByRole('button', { name: /start 3 s hold/i }).click();
  await expect(page.getByText(/Standing zero set/)).toBeVisible({ timeout: 10_000 });
  await page.getByRole('button', { name: /next: bend check/i }).click();

  await expect(page.getByText(/Pass: smooth bend/)).toBeVisible({ timeout: 15_000 });
  await page.getByRole('button', { name: /finish calibration/i }).click();
  await expect(page.getByText('All three checks passed.')).toBeVisible();
  await expect(page.getByText('SKO-Brace-DEMO')).toBeVisible();
});

test('device page: raw values and a test cue on the demo brace', async ({ page }) => {
  await page.goto('/device');
  await page.getByRole('button', { name: /try demo mode/i }).click();
  await expect(page.getByText('Shank gyro')).toBeVisible();
  await page.getByRole('button', { name: /vibration/i }).click();
  await expect(page.getByText('Test vibration cue sent')).toBeVisible();
});
