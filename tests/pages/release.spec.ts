import { expect, test, type Page } from '@playwright/test';
import { appendFile } from 'node:fs/promises';
import { PAGES_BASE, PAGES_DIR } from './build';

/** First visit: wait until the service worker has cached the app. */
async function install(page: Page) {
  await page.goto('./');
  await expect(page.getByText('KNEECARE now works offline on this device.')).toBeVisible({
    timeout: 30_000,
  });
  await page.reload(); // from here on the service worker serves the page
  await expect.poll(() => page.evaluate(() => !!navigator.serviceWorker.controller)).toBe(true);
}

test('the manifest makes the app installable', async ({ page, request }) => {
  await page.goto('./');
  const href = await page.locator('link[rel="manifest"]').getAttribute('href');
  const url = new URL(href!, page.url());
  const manifest = await (await request.get(url.href)).json();
  expect(manifest).toMatchObject({
    name: 'KNEECARE · Smart Knee Orthosis',
    short_name: 'KNEECARE',
    display: 'standalone',
  });
  expect(new URL(manifest.start_url, url).pathname).toBe(PAGES_BASE);
  const sizes = [];
  for (const icon of manifest.icons) {
    const res = await request.get(new URL(icon.src, url).href);
    expect(res.headers()['content-type'], icon.src).toBe(icon.type);
    sizes.push(`${icon.sizes} ${icon.purpose ?? 'any'}`);
  }
  expect(sizes).toEqual(expect.arrayContaining(['192x192 any', '512x512 any', '512x512 maskable']));
  const apple = await page.locator('link[rel="apple-touch-icon"]').getAttribute('href');
  expect((await request.get(new URL(apple!, page.url()).href)).headers()['content-type']).toBe(
    'image/png',
  );
});

test('works offline: deep links, a demo session, its report and every screen', async ({
  page,
  context,
}) => {
  await install(page);
  await context.setOffline(true);

  await page.goto('session/live');
  await page.getByRole('button', { name: /try demo mode/i }).click();
  await page.getByRole('button', { name: /^start$/i }).click();
  await page.waitForTimeout(6000);
  await page.getByRole('button', { name: /^stop$/i }).click();
  await expect(page.getByRole('heading', { level: 1, name: 'Session report' })).toBeVisible();
  await expect(page.locator('.recharts-surface').first()).toBeVisible();

  const nav = page.getByRole('navigation', { name: 'Main' });
  for (const [link, title] of [
    ['Patients', 'Patients'],
    ['Progress', 'Rehabilitation progress'],
    ['Validate', 'Validation'],
    ['Device', 'Device & diagnostics'],
    ['Settings', 'Settings'],
  ] as const) {
    await nav.getByRole('link', { name: link }).click();
    await expect(page.getByRole('heading', { level: 1, name: title })).toBeVisible();
  }
  expect(new URL(page.url()).pathname).toBe(`${PAGES_BASE}settings`);
});

test('a new version waits for "Update now"', async ({ page }) => {
  await install(page);
  // Any byte changed in sw.js is a new release to the browser.
  await appendFile(`${PAGES_DIR}/sw.js`, `\n// release test ${Date.now()}\n`);
  await page.evaluate(async () => (await navigator.serviceWorker.getRegistration())!.update());
  await expect(page.getByText('A new version is ready.')).toBeVisible({ timeout: 30_000 });

  const reloaded = page.waitForEvent('load');
  await page.getByRole('button', { name: 'Update now' }).click();
  await reloaded;
  await expect(page.getByRole('heading', { level: 1, name: /walk smarter/i })).toBeVisible();
  await expect(page.getByText('A new version is ready.')).toHaveCount(0);
  const waiting = await page.evaluate(
    async () => !!(await navigator.serviceWorker.getRegistration())!.waiting,
  );
  expect(waiting).toBe(false);
});
