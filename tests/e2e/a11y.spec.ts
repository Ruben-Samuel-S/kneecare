import { expect, test, type Page } from '@playwright/test';
import { auditPage } from './helpers/audit';
import { seedData } from './helpers/seed';

// Accessibility audit of every screen, with and without data, in both themes (Prompt 8).

const h1 = (page: Page, name: string | RegExp) =>
  expect(page.getByRole('heading', { level: 1, name })).toBeVisible();

/** Collects the problems of every screen, so one run shows them all. */
function collector(page: Page) {
  const found: string[] = [];
  return {
    found,
    check: async (screen: string) => {
      // Let entry animations finish: text is half transparent until then.
      await page.evaluate(() =>
        Promise.all(
          document
            .getAnimations()
            .filter((a) => a.effect?.getTiming().iterations !== Infinity)
            .map((a) => a.finished.catch(() => undefined)),
        ),
      );
      found.push(...(await auditPage(page)).map((p) => `${screen}: ${p}`));
    },
  };
}

async function setTheme(page: Page, theme: 'light' | 'dark') {
  await page.addInitScript((t) => localStorage.setItem('sko-theme', t), theme);
}

for (const theme of ['light', 'dark'] as const) {
  test(`accessibility: empty screens (${theme})`, async ({ page }) => {
    test.setTimeout(120_000);
    await setTheme(page, theme);
    const { found, check } = collector(page);
    for (const [path, title] of [
      ['/', /walk smarter/i],
      ['/patients', 'Patients'],
      ['/calibrate', 'Calibration'],
      ['/session/live', 'Live session'],
      ['/session/999', 'Session report'],
      ['/progress', 'Rehabilitation progress'],
      ['/validate', 'Validation'],
      ['/device', /Device/],
      ['/settings', 'Settings'],
      ['/nowhere', 'Page not found'],
    ] as const) {
      await page.goto(path);
      await h1(page, title);
      await expect(page.getByText('Loading…')).toHaveCount(0);
      await check(path);
    }
    expect(found).toEqual([]);
  });

  test(`accessibility: screens with data and a live brace (${theme})`, async ({ page }) => {
    test.setTimeout(180_000);
    await setTheme(page, theme);
    const { found, check } = collector(page);
    await page.goto('/');
    const ids = await seedData(page, { brace: true });

    await page.goto('/');
    await expect(page.getByRole('table')).toBeVisible();
    await expect(page.getByRole('region', { name: 'Backup reminder' })).toBeVisible();
    await check('home');
    await page.goto('/settings');
    await expect(page.getByText('1 brace session not backed up')).toBeVisible();
    await check('settings');
    await page.goto(`/session/${ids.session}`);
    await expect(page.locator('.recharts-surface').first()).toBeVisible();
    await check('report');
    await page.goto(`/progress/${ids.patient}`);
    await expect(page.locator('.recharts-surface').first()).toBeVisible();
    await check('progress');
    await page.goto(`/validate?session=${ids.session}`);
    await page.getByRole('button', { name: 'Goniometer' }).click();
    for (const [i, [t, angle]] of [
      ['2', '20'],
      ['4', '35'],
      ['6', 'x'],
    ].entries()) {
      await page.getByLabel(`Time in seconds, reading ${i + 1}`).fill(t!);
      await page.getByLabel(`Angle in degrees, reading ${i + 1}`).fill(angle!);
    }
    await expect(page.getByRole('img', { name: /Scatter plot/ })).toBeVisible();
    await check('validate');

    await page.goto('/patients');
    await page.getByRole('button', { name: 'Select P-001' }).click();
    await expect(page.getByText(/P-001 selected/)).toBeVisible();
    await check('patients');
    await page.getByRole('button', { name: 'New patient' }).click();
    await expect(page.getByRole('dialog')).toBeVisible();
    await check('patient dialog');
    await page.keyboard.press('Escape');

    // Live: stiff-knee gait, so a fault alert is on screen too.
    const nav = page.getByRole('navigation', { name: 'Main' });
    await nav.getByRole('link', { name: 'Live Session' }).click();
    await page.getByRole('button', { name: /try demo mode/i }).click();
    await page.getByLabel('Demo gait').selectOption('stiff-knee');
    await page.getByRole('button', { name: /^start$/i }).click();
    await expect(page.getByRole('button', { name: 'Dismiss alert' }).first()).toBeVisible({
      timeout: 15_000,
    });
    await check('live');
    await nav.getByRole('link', { name: 'Device' }).click();
    await expect(page.getByText('Shank gyro')).toBeVisible();
    await check('device');
    await page.getByRole('button', { name: 'Re-zero' }).click();
    await expect(page.getByRole('alertdialog')).toBeVisible();
    await check('re-zero dialog');
    expect(found).toEqual([]);
  });
}

test('the audit itself catches problems', async ({ page }) => {
  await page.goto('/settings');
  await h1(page, 'Settings');
  expect(await auditPage(page)).toEqual([]);
  await page.evaluate(() => {
    document.querySelector('main')!.insertAdjacentHTML(
      'beforeend',
      `<p style="color:#999;background:#fff">pale text</p>
       <button style="width:40px;height:40px"></button>
       <button style="width:12px;height:12px;padding:0" aria-label="tiny"></button>
       <h5>skipped level</h5><i id="twice"></i><i id="twice"></i>
       <div role="img" aria-label="chart"><button>inside</button></div>
       <div style="width:3000px;height:30px">wide</div>`,
    );
  });
  const found = (await auditPage(page)).join('\n');
  for (const expected of [
    /contrast 2\.8\d:1 "pale text"/,
    /no accessible name <button/,
    /target 12x12 px/,
    /heading jumps h2 -> h5/,
    /duplicate id "twice"/,
    /focus stop inside an image/,
    /px too wide/,
  ]) {
    expect(found).toMatch(expected);
  }
});

test('no page scrolls sideways on a phone or a tablet', async ({ page }) => {
  test.setTimeout(120_000);
  await page.goto('/');
  const ids = await seedData(page, { brace: true });
  const wide: string[] = [];
  for (const width of [360, 768, 1024]) {
    await page.setViewportSize({ width, height: 800 });
    for (const path of [
      '/',
      '/patients',
      '/calibrate',
      '/session/live',
      `/session/${ids.session}`,
      `/progress/${ids.patient}`,
      `/validate?session=${ids.session}`,
      '/device',
      '/settings',
    ]) {
      await page.goto(path);
      await expect(page.getByRole('heading', { level: 1 })).toBeVisible();
      await expect(page.getByText('Loading…')).toHaveCount(0);
      const over = await page.evaluate(
        () => document.documentElement.scrollWidth - document.documentElement.clientWidth,
      );
      if (over > 0) wide.push(`${path} at ${width} px: ${over} px too wide`);
    }
  }
  expect(wide).toEqual([]);
});

test('keyboard: focus is always visible, and a new page takes focus', async ({ page }) => {
  await page.goto('/');
  await expect(page.getByRole('heading', { name: 'No sessions yet' })).toBeVisible();
  for (let i = 0; i < 16; i++) {
    await page.keyboard.press('Tab');
    const focus = await page.evaluate(() => {
      const el = document.activeElement;
      if (!el || el === document.body) return null;
      const cs = getComputedStyle(el);
      const outline = cs.outlineStyle !== 'none' && parseFloat(cs.outlineWidth) > 0;
      return { text: el.textContent, marked: outline || cs.boxShadow !== 'none' };
    });
    if (!focus) break; // past the last control
    expect(focus.marked, `focus mark on "${focus.text}"`).toBe(true);
  }
  const nav = page.getByRole('navigation', { name: 'Main' });
  await nav.getByRole('link', { name: 'Settings' }).focus();
  await page.keyboard.press('Enter');
  await h1(page, 'Settings');
  await expect(page.getByRole('main')).toBeFocused();
});
