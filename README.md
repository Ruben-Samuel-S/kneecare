# KNEECARE · Smart Knee Orthosis

**Monitor · Analyse · Improve**

KNEECARE is the web dashboard for the Smart Knee Orthosis, an ESP32 knee brace with two motion
sensors. It connects over Web Bluetooth, shows the knee angle live at 50 Hz, detects stiff-knee
gait and hyperextension, and turns each walk into a report. It runs in the browser, works offline
and keeps all data on the device.

Built for BM4V37 Assistive Technology, CIT. **No brace at hand? Demo mode runs the whole app on
simulated walking.**

![Live session: knee angle dial, leg figure and the last 10 seconds](docs/screenshots/live.png)

> KNEECARE is a student project, not a certified medical device. Do not use it for diagnosis.

## Features

| Screen       | What it does                                                                                        |
| ------------ | --------------------------------------------------------------------------------------------------- |
| Home         | Connect the brace or start Demo mode; patients, sessions and strides this week                      |
| Patients     | Patients by code (`P-001`, never a name), side, swing target, hyperextension limit, cue type        |
| Calibrate    | Guided wizard: stand still, set zero, check the result                                              |
| Live Session | Knee angle dial, leg figure, 10 s chart with gait events, cadence, ROM, fault alerts, event marks   |
| Report       | KPIs against the previous session, mean gait cycle ± 1 SD, peak per stride, faults, notes, CSV, PDF |
| Progress     | Trends over all sessions of a patient                                                               |
| Validate     | Brace against Kinovea video or a goniometer: MAE, RMSE, max error, n and R²                         |
| Device       | Packet rate, dropped and bad packets, raw values, test cue, data rate                               |
| Settings     | Theme, backup and restore, delete all data                                                          |

Also: light and dark theme, keyboard use, reconnects by itself (3 tries) while the recording
continues, and installs as an app.

| Session report                                             | Progress                                                       |
| ---------------------------------------------------------- | -------------------------------------------------------------- |
| ![Session report](docs/screenshots/report.png)             | ![Progress over three sessions](docs/screenshots/progress.png) |
| **Validation**                                             | **Calibration**                                                |
| ![Validation against video](docs/screenshots/validate.png) | ![Calibration wizard](docs/screenshots/calibrate.png)          |
| **Home**                                                   | **Dark theme**                                                 |
| ![Home](docs/screenshots/home.png)                         | ![Live session, dark](docs/screenshots/live-dark.png)          |

All screenshots show simulated data, so their validation numbers say nothing about the accuracy
of the real brace.

## Setup

You need [Node.js](https://nodejs.org) 20.19 or newer (22 recommended).

```bash
npm install
npm run dev        # http://localhost:5173
```

Open the link, choose **Try demo mode**, then **Start**.

### With the brace

1. Use Chrome or Edge on a computer or an Android phone, with Bluetooth on.
2. Switch the brace on. It shows up as `SKO-Brace-XXXX`.
3. Choose **Connect brace** on Home and pick it in the browser's list.
4. Select a patient, run **Calibrate**, then start a live session.

Web Bluetooth needs a secure page: `https://` or `localhost`. A plain `http://192.168…` address
does not work. To test Bluetooth before the brace is ready, flash the simulator in
[`firmware/`](firmware/README.md) to any ESP32 board.

### Commands

| Command                 | What it does                                                                                             |
| ----------------------- | -------------------------------------------------------------------------------------------------------- |
| `npm test`              | Unit and component tests                                                                                 |
| `npm run test:coverage` | The same, with coverage for `src/core`                                                                   |
| `npm run test:e2e`      | Browser tests in Demo mode, including the accessibility audit                                            |
| `npm run test:pages`    | Production build under a sub-path: install, offline use, updates                                         |
| `npm run perf`          | 10-minute check at 50 Hz: memory, frame rate, lost samples (header of `scripts/perf-check.mjs` says how) |
| `npm run screenshots`   | Writes `docs/screenshots` again                                                                          |
| `npm run lint`          | ESLint, no warnings allowed                                                                              |
| `npm run build`         | Type check and production build in `dist/`                                                               |

The browser tests need Chromium once: `npx playwright install chromium`.

## Browser support

| Browser                                | Demo mode, reports, progress, validation | Real brace (Bluetooth) |
| -------------------------------------- | :--------------------------------------: | :--------------------: |
| Chrome, Edge (Windows, macOS, Android) |                   Yes                    |          Yes           |
| Firefox, Safari                        |                   Yes                    |           No           |
| Any browser on iPhone and iPad         |                   Yes                    |           No           |

The automated tests run in Chromium only.

## Architecture

```mermaid
flowchart TD
  subgraph sources["DataSource (src/core/sources)"]
    BLE["BleSource<br/>ESP32 brace, 20-byte packets"]
    MOCK["MockSource<br/>Demo mode"]
    REPLAY["ReplaySource<br/>saved session"]
  end
  BLE --> SAMPLE["Sample<br/>knee, thigh, shank, gyro, phase, flags"]
  MOCK --> SAMPLE
  REPLAY --> SAMPLE
  SAMPLE --> BUFFER["RingBuffer<br/>last 30 s"]
  BUFFER -->|requestAnimationFrame| LIVE["Live screen<br/>dial, leg figure, chart"]
  SAMPLE --> WORKER["Analysis worker<br/>gait events, strides, faults"]
  WORKER -->|once per stride| LIVE
  SAMPLE --> RECORDER["SessionRecorder"]
  RECORDER --> DB[("IndexedDB<br/>on this device")]
  WORKER --> DB
  DB --> VIEWS["Report, Progress, Validate"]
```

- **One analysis path.** Live, replay and saved sessions all go through `OnlineGaitAnalyzer`
  (`src/core/analysis/online.ts`), so a report always matches what the live screen showed.
- **The brace decides the cues.** The ESP32 fires vibration and sound itself, with or without
  the app. The app runs the same algorithms for analysis, replay and Demo mode.
- **Smooth at 50 Hz.** Samples go into typed arrays, not React state. The chart redraws once per
  frame and the analysis runs in a Web Worker.
- **`src/core` is plain TypeScript**, with no React, storage or interface code in it.

```
src/app/         router, layout, theme
src/components/  shared parts (KneeDial, LegFigure, LiveChart, KpiCard)
src/features/    one folder per screen
src/core/        protocol, data sources, analysis, buffers, worker
src/data/        IndexedDB schema and queries
src/store/       connection, session, live values, settings
tests/           browser tests
firmware/        ESP32 simulator for Bluetooth tests
```

Built with React 19, TypeScript, Vite, Tailwind CSS, shadcn/ui, Zustand, uPlot, Recharts, Dexie
and Zod.

## Protocol summary

Bluetooth Low Energy, protocol v2.0. Full contract: [docs/PROTOCOL.md](docs/PROTOCOL.md); test
packets for firmware and app: [docs/protocol-vectors.json](docs/protocol-vectors.json).

| Item            | UUID         | Use                                                            |
| --------------- | ------------ | -------------------------------------------------------------- |
| Service         | `6e400001-…` | Advertised by `SKO-Brace-XXXX`                                 |
| Data (notify)   | `6e400003-…` | One 20-byte packet per sample, 50 Hz (25 or 100 possible)      |
| Control (write) | `6e400002-…` | Start, stop, set zero, targets, test cue, data rate            |
| Status (notify) | `6e400004-…` | JSON once a second: firmware, battery, calibrated, rate, error |

The data packet is little-endian:

| Bytes | Field                  | Unit          | Bytes | Field        | Meaning                           |
| ----: | ---------------------- | ------------- | ----: | ------------ | --------------------------------- |
|   0–1 | sequence number        | +1 per packet |    14 | phase        | 0 unknown, 1 stance, 2 swing      |
|   2–5 | time since start       | ms            |    15 | events       | heel strike, toe-off, cue fired   |
|   6–7 | knee angle (flexion +) | 0.01°         | 16–17 | foot sensors | heel, forefoot (0 if not fitted)  |
|  8–11 | thigh and shank angle  | 0.01° each    |    18 | flags        | calibrated, sensor errors, cue on |
| 12–13 | shank angular velocity | 0.1 °/s       |    19 | battery      | 0–100 %                           |

Gaps in the sequence number count as dropped packets. Broken packets are counted and skipped.

## Privacy

Patients are stored by code only. Sessions stay in the browser's storage on this device: there is
no server, account or tracking. KNEECARE asks the browser to keep the data when the disk runs
low; **Settings** shows whether it agreed. Clearing the browser's site data still deletes
everything, so download a backup in **Settings** regularly. Home reminds you when sessions
recorded with the brace have none.

## Deploy

Every push runs lint, type check, all tests and the build
([.github/workflows/ci.yml](.github/workflows/ci.yml)). A push to `main` also publishes to GitHub
Pages. Set this once in the GitHub repository: **Settings → Pages → Source → GitHub Actions**.

## Documents

- [Software plan](docs/SOFTWARE_PLAN.md): the specification
- [Bluetooth protocol](docs/PROTOCOL.md)
- [Firmware and the ESP32 simulator](firmware/README.md)
