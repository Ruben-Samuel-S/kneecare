// Performance check (plan Section 12, Prompt 8): a demo session recorded at 50 Hz, watched for
// memory growth, dropped frames and lost samples. Runs in real time.
//
//   npm run build && npm run preview        (in one terminal)
//   npm run perf                            (in another; 10 minutes)
//   npm run perf -- --minutes 2 --url http://localhost:4173
//
// Exits with 1 if a limit below is broken.
import { chromium } from '@playwright/test';

const arg = (name, fallback) => {
  const i = process.argv.indexOf(`--${name}`);
  return i > 0 ? process.argv[i + 1] : fallback;
};
const minutes = Number(arg('minutes', '10'));
const url = arg('url', 'http://localhost:4173');
const SAMPLE_EVERY_S = 30;

// A recording is kept in memory until Stop: 50 Hz x 20 bytes is 0.06 MB a minute, plus the
// stride list. Growth well above that is a leak.
const LIMITS = { heapMbPerMinute: 0.3, minFps: 30, sampleLossPct: 2, listenerGrowth: 20 };

const browser = await chromium.launch();
const page = await browser.newPage({ viewport: { width: 1440, height: 900 } });
const errors = [];
page.on('pageerror', (e) => errors.push(String(e)));
page.on('console', (m) => m.type() === 'error' && errors.push(m.text()));

await page.goto(new URL('session/live', url.replace(/\/?$/, '/')).href);
await page.getByRole('button', { name: /try demo mode/i }).click();
await page.getByRole('meter', { name: 'Knee angle' }).waitFor();
// All three gait patterns, so faults and alerts are exercised too.
await page.getByLabel('Demo gait').selectOption('mixed');
await page.getByRole('button', { name: /^start$/i }).click();
const startedAt = Date.now();

await page.evaluate(() => {
  const w = window;
  w.__perf = { frames: 0, worst: 0, long: 0 };
  let last = performance.now();
  const loop = (t) => {
    w.__perf.frames++;
    w.__perf.worst = Math.max(w.__perf.worst, t - last);
    last = t;
    requestAnimationFrame(loop);
  };
  requestAnimationFrame(loop);
  new PerformanceObserver((l) => (w.__perf.long += l.getEntries().length)).observe({
    type: 'longtask',
  });
});

const cdp = await page.context().newCDPSession(page);
await cdp.send('Performance.enable');

async function measure() {
  // Frames first: the forced garbage collection below causes a pause of its own.
  const p = await page.evaluate(() => {
    const r = { ...window.__perf };
    Object.assign(window.__perf, { frames: 0, worst: 0, long: 0 });
    return r;
  });
  await cdp.send('HeapProfiler.collectGarbage');
  const { metrics } = await cdp.send('Performance.getMetrics');
  const m = Object.fromEntries(metrics.map((x) => [x.name, x.value]));
  await page.evaluate(() => (window.__perf.worst = 0));
  return {
    s: Math.round((Date.now() - startedAt) / 1000),
    heapMb: m.JSHeapUsedSize / 1e6,
    nodes: m.Nodes,
    listeners: m.JSEventListeners,
    cpu: m.TaskDuration,
    ...p,
  };
}

const rows = [];
let prev = await measure();
console.log('time   heap MB  DOM nodes  listeners   fps  worst frame  long tasks  main thread');
while ((Date.now() - startedAt) / 1000 < minutes * 60) {
  await page.waitForTimeout(SAMPLE_EVERY_S * 1000);
  const r = await measure();
  const dt = r.s - prev.s;
  r.fps = r.frames / dt;
  r.busyPct = ((r.cpu - prev.cpu) / dt) * 100;
  prev = r;
  rows.push(r);
  console.log(
    `${String(r.s).padStart(4)}s ${r.heapMb.toFixed(2).padStart(9)} ${String(r.nodes).padStart(10)} ${String(r.listeners).padStart(10)} ${r.fps.toFixed(0).padStart(5)} ${`${r.worst.toFixed(0)} ms`.padStart(12)} ${String(r.long).padStart(11)} ${`${r.busyPct.toFixed(0)} %`.padStart(12)}`,
  );
}

await page.getByRole('button', { name: /^stop$/i }).click();
const seconds = (Date.now() - startedAt) / 1000;
const stopAt = Date.now();
await page.getByRole('heading', { level: 1, name: /Session report/ }).waitFor();
const reportMs = Date.now() - stopAt;
const saved = await page.evaluate(async () => {
  for (const { name } of await indexedDB.databases()) {
    const db = await new Promise((res, rej) => {
      const r = indexedDB.open(name);
      r.onsuccess = () => res(r.result);
      r.onerror = () => rej(r.error);
    });
    if (!db.objectStoreNames.contains('sessions')) continue;
    const all = await new Promise((res) => {
      const r = db.transaction('sessions').objectStore('sessions').getAll();
      r.onsuccess = () => res(r.result);
    });
    const s = all.at(-1);
    return { samples: s.sampleCount, strides: s.summary.strideCount };
  }
  return null;
});
await browser.close();

// Least-squares slope of the heap after the first minute (the 30 s live buffer is full).
const late = rows.filter((r) => r.s >= 60);
const mean = (f) => late.reduce((a, r) => a + f(r), 0) / late.length;
const mt = mean((r) => r.s / 60);
const mh = mean((r) => r.heapMb);
const slope =
  late.reduce((a, r) => a + (r.s / 60 - mt) * (r.heapMb - mh), 0) /
  late.reduce((a, r) => a + (r.s / 60 - mt) ** 2, 0);
const lossPct = (1 - saved.samples / (seconds * 50)) * 100;

const checks = [
  [`heap growth ${slope.toFixed(3)} MB/min`, slope <= LIMITS.heapMbPerMinute],
  [
    `lowest frame rate ${Math.min(...rows.map((r) => r.fps)).toFixed(0)} fps`,
    rows.every((r) => r.fps >= LIMITS.minFps),
  ],
  [
    `${saved.samples} samples saved in ${seconds.toFixed(0)} s (${lossPct.toFixed(2)} % below 50 Hz)`,
    lossPct <= LIMITS.sampleLossPct,
  ],
  [
    `listeners ${late[0].listeners} -> ${late.at(-1).listeners}`,
    late.at(-1).listeners - late[0].listeners <= LIMITS.listenerGrowth,
  ],
  [`${errors.length} console errors`, errors.length === 0],
];
console.log(`\n${saved.strides} strides; report opened ${reportMs} ms after Stop`);
for (const [text, ok] of checks) console.log(`${ok ? 'PASS' : 'FAIL'}  ${text}`);
for (const e of errors.slice(0, 5)) console.log(`  ${e}`);
process.exit(checks.every(([, ok]) => ok) ? 0 : 1);
