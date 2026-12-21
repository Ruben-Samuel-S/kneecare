import { defineConfig, devices } from '@playwright/test';
import { PAGES_BASE, PAGES_DIR, PAGES_PORT } from './tests/pages/build';

/**
 * Release tests (npm run test:pages): the production build, served under a sub-path like
 * GitHub Pages does. Install data, offline use and the update prompt exist only there.
 */
export default defineConfig({
  testDir: './tests/pages',
  forbidOnly: !!process.env.CI,
  workers: 1,
  timeout: 120_000,
  reporter: process.env.CI ? 'github' : 'list',
  use: {
    baseURL: `http://localhost:${PAGES_PORT}${PAGES_BASE}`,
    screenshot: 'only-on-failure',
  },
  projects: [{ name: 'chromium', use: { ...devices['Desktop Chrome'] } }],
  webServer: {
    command: `npx vite build --outDir ${PAGES_DIR} --emptyOutDir && npx vite preview --outDir ${PAGES_DIR} --port ${PAGES_PORT} --strictPort`,
    env: { BASE_PATH: PAGES_BASE },
    url: `http://localhost:${PAGES_PORT}${PAGES_BASE}`,
    reuseExistingServer: false,
    timeout: 180_000,
  },
});
