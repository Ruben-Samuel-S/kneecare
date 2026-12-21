import { expect, test, type Page } from '@playwright/test';
import { seedData } from '../e2e/helpers/seed';

// Screenshots for the README, the project report and the slides: npm run screenshots
// Demo data only. Written to docs/screenshots.

test.use({ viewport: { width: 1440, height: 900 }, deviceScaleFactor: 1.5 });

async function shot(page: Page, name: string, fullPage = false) {
  await page.evaluate(() => document.fonts.ready);
  await page.mouse.move(0, 0);
  await page.screenshot({ path: `docs/screenshots/${name}.png`, fullPage });
}

/** The session's own knee curve as a Kinovea file: 30 fps, filmed from 2 s on, 5 % low, noisy. */
const kinoveaCsv = (page: Page, session: number) =>
  page.evaluate(async (id) => {
    const load = (path: string) => import(/* @vite-ignore */ path);
    const { db, loadSessionSamples } = await load('/src/data/index.ts');
    const { braceKneeSeries, interpolateAt } = await load('/src/core/analysis/index.ts');
    const brace = braceKneeSeries((await loadSessionSamples(db, id)).samples);
    let seed = 7;
    const noise = () => (seed = (seed * 16807) % 2147483647) / 2147483647 - 0.5;
    const rows = ['Time (ms);Knee angle'];
    for (let i = 0; i < 900; i++) {
      const t = (i * 1000) / 30;
      const flexion = interpolateAt(brace, 2000 + t) * 0.95 - 0.5 + noise() * 4;
      rows.push(`${t.toFixed(1)};${(180 - flexion).toFixed(2)}`);
    }
    return rows.join('\n');
  }, session);

for (const theme of ['light', 'dark'] as const) {
  test(`screens (${theme})`, async ({ page }) => {
    test.setTimeout(240_000);
    const suffix = theme === 'dark' ? '-dark' : '';
    await page.addInitScript((t) => localStorage.setItem('sko-theme', t), theme);
    await page.goto('/');
    const ids = await seedData(page);

    if (theme === 'light') {
      await page.goto(`/session/${ids.session}`);
      await expect(page.locator('.recharts-surface').first()).toBeVisible();
      await shot(page, 'report', true);
      await page.pdf({ path: 'test-results/report.pdf', preferCSSPageSize: true });

      await page.goto(`/progress/${ids.patient}`);
      await expect(page.locator('.recharts-surface').first()).toBeVisible();
      await shot(page, 'progress', true);

      await page.goto(`/validate?session=${ids.session}`);
      await page.getByLabel('Reference CSV file').setInputFiles({
        name: 'side-view-walk.csv',
        mimeType: 'text/csv',
        buffer: Buffer.from(await kinoveaCsv(page, ids.session)),
      });
      await expect(page.getByRole('img', { name: /Scatter plot/ })).toBeVisible();
      await shot(page, 'validate', true);
    }

    await page.goto('/patients');
    await page.getByRole('button', { name: 'Select P-001' }).click();
    if (theme === 'light') await shot(page, 'patients');

    const nav = page.getByRole('navigation', { name: 'Main' });
    await nav.getByRole('link', { name: 'Live Session' }).click();
    await page.getByRole('button', { name: /try demo mode/i }).click();
    if (theme === 'light') {
      await page.getByRole('link', { name: 'Calibrate' }).click();
      await page.getByRole('button', { name: /next: stand still/i }).click();
      await page.getByRole('button', { name: /start 3 s hold/i }).click();
      await page.waitForTimeout(1500);
      await shot(page, 'calibrate');
      await nav.getByRole('link', { name: 'Live Session' }).click();
    }
    await page.getByLabel('Demo gait').selectOption('mixed');
    await page.getByRole('button', { name: /^start$/i }).click();
    // Mid-walk, with a fault alert on screen.
    await page.waitForTimeout(14_000);
    await expect(page.getByRole('button', { name: 'Dismiss alert' }).first()).toBeVisible({
      timeout: 30_000,
    });
    await page.waitForTimeout(1200);
    await shot(page, `live${suffix}`);
    if (theme === 'light') {
      await nav.getByRole('link', { name: 'Home' }).click();
      await expect(page.getByRole('table')).toBeVisible();
      await shot(page, 'home');
      await nav.getByRole('link', { name: 'Device' }).click();
      await page.waitForTimeout(1500);
      await shot(page, 'device');
    }
  });
}
