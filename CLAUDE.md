# CLAUDE.md

**KNEECARE** (tagline "Smart Knee Orthosis") is a clinic-grade web dashboard that connects to
an ESP32 knee brace over Web Bluetooth for live gait monitoring, calibration, session reports,
progress and validation.

**Always read `docs/SOFTWARE_PLAN.md` before starting a task.** It is the spec: screens
(Section 3), architecture (4), BLE contract (5), algorithms (6), data model (7) and quality
rules (8). If a request conflicts with the plan, say so before coding.

## Commands

| Command                           | What it does                                               |
| --------------------------------- | ---------------------------------------------------------- |
| `npm run dev`                     | Vite dev server on http://localhost:5173                   |
| `npm test`                        | Vitest unit + component tests (once)                       |
| `npm run test:watch`              | Vitest in watch mode                                       |
| `npm run test:coverage`           | Coverage for `src/core` (target ≥ 80%)                     |
| `npm run test:e2e`                | Playwright E2E (starts the dev server itself)              |
| `npm run test:pages`              | Release tests: Pages-style build, install, offline, update |
| `npm run perf`                    | 10 min at 50 Hz against a running preview (memory, fps)    |
| `npm run screenshots`             | Rewrites `docs/screenshots` (demo data)                    |
| `npm run lint` / `lint:fix`       | ESLint, zero warnings allowed                              |
| `npm run format` / `format:check` | Prettier                                                   |
| `npm run typecheck`               | `tsc -b` (strict)                                          |
| `npm run build`                   | Typecheck + production build to `dist/`                    |

Run lint, typecheck and tests before saying a task is done.

## Stack

Vite 8 + React 19 + TypeScript (strict) · Tailwind CSS v4 (CSS-first config in
`src/index.css`) + shadcn/ui (Radix) + lucide-react · React Router 7 · Zustand · uPlot (live
charts) · Recharts (report charts) · Dexie (IndexedDB) · Zod · Web Bluetooth · Web Workers ·
vite-plugin-pwa · Vitest + Testing Library + Playwright · ESLint + Prettier + Husky +
lint-staged · GitHub Actions → GitHub Pages.

## Folder rules

```
src/app/           router, layout, providers, theme
src/components/ui/ shadcn/ui components only (generated, then lightly edited)
src/components/    shared app components (KneeDial, LegFigure, LiveChart, KpiCard, StatusBar)
src/features/<x>/  one folder per screen: connect, calibrate, live, report, progress,
                   patients, validate, device, settings
src/core/          framework-free logic: protocol/, sources/, analysis/, buffer/, workers/
src/data/          Dexie schema + repositories
src/store/         Zustand stores (connection, session, patients, settings)
src/lib/           utils, formatters, csv
src/test/          Vitest setup
tests/e2e/         Playwright specs (Demo mode); tests/pages/ release build; tests/screenshots/
docs/              SOFTWARE_PLAN.md, PROTOCOL.md, protocol-vectors.json
firmware/          ESP32 code (hardware track)
```

- `src/core/**` must not import React, the DOM UI, stores or Dexie. Pure functions in, data out.
- Features may import from `core`, `data`, `store`, `components`, `lib`. `core` imports nothing
  from the app.
- Import with the `@/` alias (`@/core/protocol`), not long relative paths.
- Unit tests sit next to the code: `foo.ts` → `foo.test.ts`.

## Coding standards (plan Section 8)

- TypeScript strict. **No `any` in `src/core/`** (ESLint enforces it). Use `unknown` + Zod.
- Every function in `core/analysis` is pure and unit-tested with synthetic signals from
  `MockSource`. Parser tests cover every vector in `docs/protocol-vectors.json`.
- Coverage target ≥ 80% in `src/core`. Component tests for KneeDial, LiveChart, KpiCard.
- E2E (Demo mode): connect demo → calibrate → live 20 s → stop → report shows strides → CSV.
- Performance at 50 Hz: fixed-size ring buffer (typed arrays, no array growth), redraw on
  `requestAnimationFrame`, analysis in the Web Worker, `React.memo` on heavy components. Do not
  push every sample through React state.
- Errors: BLE disconnect → banner + auto-reconnect (3 tries), recording continues. Bad packets
  are counted, never thrown to the UI. The packet parser never throws.
- Git: feature branches, small PRs, Conventional Commits (`feat:`, `fix:`, `test:`, `docs:`,
  `chore:`). PR template asks for screenshots. Husky runs lint-staged on commit.

## UI reference and branding

- Brand: **KNEECARE**, tagline "Smart Knee Orthosis", strapline "Monitor · Analyse · Improve".
  Use KNEECARE in the sidebar, title bar, PWA manifest and reports. Protocol docs keep the
  hardware name (Smart Knee Orthosis, device `SKO-Brace-XXXX`).
- Visual reference for every screen: [`docs/ui-reference.webp`](docs/ui-reference.webp):
  navy sidebar with icon + label nav, white cards on a light blue-grey page, cyan accents,
  KPI cards with an icon and trend arrows. Follow its look, but these decisions override it:
  - Live screen keeps the plan's **huge knee angle on a semicircular dial** plus the
    2-segment leg SVG (no product photo).
  - **No step symmetry or step-time asymmetry**: the brace senses one leg (plan 1.3). Use
    stance %, cadence or fault rate instead.
  - "Foot contact" is shown only when the FSR-fitted flag is set.
  - No "success rate" KPI on Home; show real numbers (patients, sessions, strides this week).
  - Targets are the plan's: minimum peak swing flexion, hyperextension limit, cue mode.
  - The calibration wizard (not in the image) is required, designed in the same style.
  - Validation shows MAE, RMSE, max error, n and R².

## Design system (plan Section 2.3)

Tokens live in `src/index.css` as CSS variables (light + `.dark`) and are exposed to Tailwind:
`bg-primary` (navy #15397A), `accent` (cyan #00B0F0, live line + focus ring), `success`,
`warning`, `danger`, `bg-surface` / `bg-surface-page`, `text-text` / `text-text-muted`. shadcn
slots (`background`, `card`, `muted`, `destructive`, `ring`, `border`) map onto these.

- Radius: `rounded-card` (12 px) for cards, `rounded-input` (8 px) for inputs and buttons.
  One shadow: `shadow-soft`.
- Font: Inter Variable (self-hosted via @fontsource). Live numbers use the `tnum` utility.
- Status = icon + text, never colour alone. `accent` and `warning` fail AA as small text on
  white: use them as fills, lines, icons and borders.
- 8 px spacing grid (Tailwind steps 2, 4, 6, 8 …).
- Dark mode is class-based (`html.dark`), stored in localStorage `sko-theme`.
- When adding a shadcn component, read `src/components/ui/README.md` (accent hover fix).
- Building blocks: `PageHeader`, `SectionCard`, `KpiCard`, `StatusBadge`, `ConnectionBadge`,
  `EmptyState`, `ConfirmDialog`, `Loading` / `LoadError` (`src/components`). Every page that
  reads stored data shows all four states: loading, error, empty, data.
- `tests/e2e/a11y.spec.ts` audits every screen (contrast, names, headings, focus, target size,
  sideways scroll). Add new screens there.

## Domain notes

- BLE protocol v2.0 (plan Section 5) is frozen: 20-byte little-endian packet, service
  `6e400001-…`. Change it only with the hardware team and update PROTOCOL.md + vectors.
- The ESP32 is the source of truth for live cues. The app mirrors the algorithms for replay,
  cross-checks and Demo mode.
- All analysis goes through `OnlineGaitAnalyzer` (`src/core/analysis/online.ts`), sample by
  sample: live (in the worker via `AnalysisHost`), replay and saved sessions
  (`analyzeSamples`). Do not write a second batch path; packet event bits are not used.
- Patients are stored by code (`P-001`), never full name. All data stays on the device.
- `src/lib/storage.ts` asks the browser for persistent storage after each saved session and
  tracks the last backup. Home and Settings remind only about brace sessions, not demo walks.
- Web Bluetooth needs Chrome/Edge (not iOS/Safari). Demo mode must always work without it.

## Deploy

CI (`.github/workflows/ci.yml`) runs lint, format check, typecheck, tests, build and the browser
tests on every push. On `main` it deploys `dist/` to GitHub Pages with `BASE_PATH=/<repo>/`; the router
reads `import.meta.env.BASE_URL`. In the GitHub repo, set Settings → Pages → Source to
"GitHub Actions".
