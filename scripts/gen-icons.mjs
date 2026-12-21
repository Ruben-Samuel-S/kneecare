// Draws the PWA icons from public/favicon.svg with Playwright's Chromium:
//   node scripts/gen-icons.mjs
import { readFile } from 'node:fs/promises';
import { chromium } from '@playwright/test';

const svg = await readFile('public/favicon.svg', 'utf8');
// Systems cut their own shape out of maskable and Apple icons: fill the corners, and keep the
// drawing inside the middle 80 %.
const fullBleed = svg.replace(/rx="\d+"/, '');

const icons = [
  { file: 'icon-192.png', size: 192, art: svg, scale: 1 },
  { file: 'icon-512.png', size: 512, art: svg, scale: 1 },
  { file: 'icon-maskable-512.png', size: 512, art: fullBleed, scale: 0.8 },
  { file: 'apple-touch-icon.png', size: 180, art: fullBleed, scale: 0.9 },
];

const browser = await chromium.launch();
for (const { file, size, art, scale } of icons) {
  const page = await browser.newPage({ viewport: { width: size, height: size } });
  const inner = size * scale;
  await page.setContent(
    `<style>*{margin:0}body{width:${size}px;height:${size}px;display:grid;place-items:center;${scale < 1 ? 'background:#15397A' : ''}}svg{display:block;width:${inner}px;height:${inner}px}</style>${art}`,
  );
  await page.screenshot({ path: `public/${file}`, omitBackground: true });
  await page.close();
  console.log(`public/${file}`);
}
await browser.close();
