import { expect, test } from '@playwright/test';

test('home page loads and theme toggles', async ({ page }) => {
  await page.goto('/');
  await expect(page.getByRole('heading', { level: 1, name: 'Smart Knee Orthosis' })).toBeVisible();

  await page.getByRole('button', { name: /switch to dark mode/i }).click();
  await expect(page.locator('html')).toHaveClass(/dark/);
});
