import { expect, test } from '@playwright/test';
import { seedData } from './helpers/seed';

for (const theme of ['light', 'dark'] as const) {
  test(`the PDF report is light, without app chrome, with full-width charts (${theme})`, async ({
    page,
  }) => {
    await page.addInitScript((t) => localStorage.setItem('sko-theme', t), theme);
    await page.goto('/');
    const { session } = await seedData(page);
    await page.goto(`/session/${session}`);
    await expect(page.locator('.recharts-surface')).toHaveCount(2);

    await page.emulateMedia({ media: 'print' });
    await page.setViewportSize({ width: 703, height: 1000 }); // A4 minus its margins
    await expect(page.getByRole('navigation', { name: 'Main' })).toBeHidden();
    await expect(page.getByRole('button', { name: 'Save as PDF' })).toBeHidden();
    await expect(page.locator('body')).toHaveCSS('background-color', 'rgb(255, 255, 255)');

    const charts = await page.locator('.recharts-surface').evaluateAll((all) =>
      all.map((svg) => {
        const card = svg.closest('section')!.getBoundingClientRect();
        const box = svg.getBoundingClientRect();
        return {
          fill: box.width / card.width,
          height: box.height,
          inside: box.bottom < card.bottom,
        };
      }),
    );
    for (const c of charts) {
      expect(c.fill).toBeGreaterThan(0.85);
      expect(c.height).toBeGreaterThan(150);
      expect(c.inside).toBe(true);
    }
  });
}
