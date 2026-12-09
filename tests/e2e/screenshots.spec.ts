import { expect, test } from '@playwright/test';

// Home in light and dark mode (Prompt 3). Saved to docs/screenshots for the README.
for (const theme of ['light', 'dark'] as const) {
  test(`home screenshot (${theme})`, async ({ page }) => {
    test.setTimeout(60_000); // first load can be slow while the dev server warms up
    await page.setViewportSize({ width: 1440, height: 900 });
    await page.addInitScript((t) => localStorage.setItem('sko-theme', t), theme);
    await page.goto('/');
    await expect(page.getByRole('heading', { name: 'No sessions yet' })).toBeVisible();
    await page.evaluate(() => document.fonts.ready);
    await page.screenshot({ path: `docs/screenshots/home-${theme}.png` });
  });
}
