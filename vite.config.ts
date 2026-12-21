/// <reference types="vitest/config" />
import { fileURLToPath, URL } from 'node:url';
import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import tailwindcss from '@tailwindcss/vite';
import { VitePWA } from 'vite-plugin-pwa';

// GitHub Pages serves the app from /<repo-name>/. CI sets BASE_PATH for the deploy build;
// local dev, preview and tests use "/".
const base = process.env.BASE_PATH ?? '/';

export default defineConfig({
  base,
  define: {
    __APP_VERSION__: JSON.stringify(process.env.npm_package_version ?? '0.0.0'),
  },
  plugins: [
    react(),
    tailwindcss(),
    VitePWA({
      // UpdatePrompt asks before switching: never replace files under a running session.
      registerType: 'prompt',
      injectRegister: 'auto',
      includeAssets: ['favicon.svg', 'apple-touch-icon.png'],
      manifest: {
        name: 'KNEECARE · Smart Knee Orthosis',
        short_name: 'KNEECARE',
        lang: 'en',
        categories: ['health', 'medical'],
        description:
          'Real-time gait monitoring and rehabilitation feedback for the smart knee brace.',
        theme_color: '#15397A',
        background_color: '#F7FAFE',
        display: 'standalone',
        start_url: '.',
        scope: '.',
        icons: [
          // PNGs come from scripts/gen-icons.mjs.
          { src: 'icon-192.png', sizes: '192x192', type: 'image/png' },
          { src: 'icon-512.png', sizes: '512x512', type: 'image/png' },
          {
            src: 'icon-maskable-512.png',
            sizes: '512x512',
            type: 'image/png',
            purpose: 'maskable',
          },
          { src: 'favicon.svg', sizes: 'any', type: 'image/svg+xml' },
        ],
      },
      workbox: {
        globPatterns: ['**/*.{js,css,html,svg,png,woff2}'],
        // English UI: skip precaching Inter subsets the browser never requests.
        globIgnores: ['**/inter-{cyrillic,cyrillic-ext,greek,greek-ext,vietnamese}-*.woff2'],
        navigateFallback: 'index.html',
      },
    }),
  ],
  resolve: {
    alias: {
      '@': fileURLToPath(new URL('./src', import.meta.url)),
    },
  },
  worker: {
    format: 'es',
  },
  test: {
    globals: true,
    environment: 'jsdom',
    setupFiles: ['./src/test/setup.ts'],
    include: ['src/**/*.{test,spec}.{ts,tsx}'],
    css: false,
    // Lazy screens and the live engine are slower to load under coverage instrumentation.
    testTimeout: 120_000, // whole-app tests on a laptop running on battery
    // Each worker holds its own jsdom and app: one per core runs a 16 GB laptop out of memory.
    maxWorkers: '50%',
    coverage: {
      provider: 'v8',
      include: ['src/core/**/*.ts'],
      exclude: [
        'src/core/**/index.ts',
        'src/core/**/*.test.ts',
        'src/core/workers/analysis.worker.ts',
        'src/core/workers/client.ts',
      ],
      reporter: ['text', 'html', 'lcov'],
      // Plan Section 8: at least 80% in src/core.
      thresholds: { statements: 80, branches: 80, functions: 80, lines: 80 },
    },
  },
});
