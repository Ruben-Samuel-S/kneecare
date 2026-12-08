# Smart Knee Orthosis: Software Development Plan

**Project:** Smart Knee Orthosis for Real-Time Gait Monitoring and Rehabilitation Feedback
**Course:** BM4V37 Assistive Technology, CIT
**Software scope:** Web dashboard (UI/UX + data + analysis) and the BLE contract the ESP32 firmware must follow
**Build window:** 9 Dec 2026 to 23 Dec 2026 (final review 25 Dec 2026)
**Version:** 1.0 (8 Dec 2026)

---

## 0. How to use this file

1. Create a new GitHub repo named `smart-knee-orthosis`.
2. Save this file in the repo as `docs/SOFTWARE_PLAN.md`.
3. Open the repo in VS Code with Claude Code.
4. Run the prompts in **Section 12** one by one, in order. Each prompt points back to sections of this file.
5. Hardware runs in parallel. **Section 11** shows what the hardware side must deliver and when.

> If you want to reuse code from the older `kneequest` repo (packet parser, mock/replay sources, recorder), copy the ideas only. **The packet format has changed** (Section 5).

---

## 1. Goals and scope

### 1.1 Product goal
A professional, clinic-grade web dashboard that connects to the knee brace over Bluetooth and:
- shows the **live knee angle**, **gait phase**, **cadence** and **ROM**
- logs **stiff-knee** and **hyperextension** events (the brace vibrates; the app records and shows them)
- runs a **calibration wizard**
- saves **sessions**, builds **session reports** (PDF/CSV) and shows **progress across sessions**
- includes a **validation tool** that compares brace angles with goniometer/Kinovea readings (MAE, RMSE)

### 1.2 In scope (must-have by 23 Dec)
| # | Feature |
|---|---------|
| F1 | Connect to the brace over Web Bluetooth; Demo mode with simulated data |
| F2 | Live session screen: knee angle dial, live chart, phase, cadence, ROM, fault counters |
| F3 | Calibration wizard (sensor check, standing zero, bend check) |
| F4 | Patient profiles with affected side and therapist targets |
| F5 | Record, save and replay sessions (stored locally in IndexedDB) |
| F6 | Session report: KPIs, gait-cycle curve, stride trends; export PDF and CSV |
| F7 | Progress view across sessions |
| F8 | Device page: battery, firmware, packet rate, dropped packets, test cue, send targets |
| F9 | Validation tool: import reference data, compute MAE / RMSE, scatter plot |

### 1.3 Out of scope (future work)
Cloud sync and login, ML gait classification, multi-patient clinic server, iOS support (Safari has no Web Bluetooth), both-leg symmetry.

### 1.4 Non-functional requirements
| Area | Target |
|------|--------|
| Live update | 50 Hz data, smooth 60 fps UI, under 100 ms from packet to screen |
| Reliability | Auto-reconnect; no crash on bad or dropped packets; drop counter visible |
| Privacy | Data stays on the device; patients stored by code (e.g. `P-001`), not full name |
| Accessibility | WCAG 2.1 AA contrast; status always shown with icon + text, not colour alone; keyboard usable |
| Browsers | Chrome / Edge on Windows, macOS, Android, Linux. Show a clear message on unsupported browsers |
| Code quality | TypeScript strict, linted, unit-tested core logic, CI on every push |

---

## 2. Users and UX principles

### 2.1 Users
- **Physiotherapist (main user):** runs sessions, sets targets, reads reports.
- **Patient:** wears the brace and watches the live screen during walking practice.
- **Evaluator (review panel):** wants a clear, credible demo.

### 2.2 UX principles (what makes it look "professional")
1. **One main number per screen.** The live knee angle is huge and readable from 2 m away.
2. **Status is always visible.** A top bar shows connection, battery, patient and recording state.
3. **Colour has meaning, used sparingly.** Navy = brand, green = OK, amber = warning, red = fault. Never colour alone; always icon + label.
4. **Every state is designed.** Empty, loading, error, disconnected and "unsupported browser" each have a proper screen.
5. **Consistent spacing and type scale.** 8 px spacing grid, one font family, tabular numbers for all live values.
6. **Fast and forgiving.** Confirm before deleting; undo where possible; keyboard shortcuts (Space = start/stop).
7. **Clinical language.** "Peak swing flexion", "stance", "swing", "cadence (steps/min)", with tooltips for terms.

### 2.3 Design system (tokens)
| Token | Value | Use |
|-------|-------|-----|
| `primary` | `#15397A` (navy) | headers, primary buttons |
| `accent` | `#00B0F0` (cyan) | highlights, live line, focus ring |
| `success` | `#1E8449` | OK, within target |
| `warning` | `#D68910` | hyperextension, low battery |
| `danger` | `#C0392B` | stiff-knee fault, errors |
| `surface` | `#FFFFFF` / `#F7FAFE` | cards / page background |
| `text` | `#1A1F36` / muted `#4A5568` | body / secondary |
| Font | Inter (fallback system-ui) | all text; `font-variant-numeric: tabular-nums` for numbers |
| Radius | 12 px cards, 8 px inputs | |
| Shadow | one soft shadow level only | |

Dark mode: same tokens with a dark surface (`#0F172A`). Required, because it looks good in demos and helps in dim rooms.

---

## 3. Screens (information architecture)

```
/                 Home (connect, demo mode, recent sessions)
/patients         Patient list + create/edit (code, affected side, targets)
/calibrate        Calibration wizard (3 steps)
/session/live     Live session
/session/:id      Session report
/progress/:pid    Progress across sessions for one patient
/validate         Validation tool
/device           Device & diagnostics
/settings         Settings, export/import, delete all data
```

### 3.1 Home
- Large **Connect brace** button (Web Bluetooth) and secondary **Try demo mode** button.
- Device card after connecting: name, battery, firmware, signal state.
- Recent sessions table (patient, date, duration, strides, fault %).

### 3.2 Patients
- Table with search. Create/edit dialog: patient code, affected side (Left/Right), notes.
- **Targets** (therapist-set, saved per patient, sent to brace):
  - Minimum peak swing flexion target (default 40°, range 20 to 70°)
  - Hyperextension limit (default 0°, range −10 to +5°)
  - Cue mode: vibration / audio / both / off; intensity 1 to 3

### 3.3 Calibration wizard
1. **Sensor check:** live thigh and shank angles move when the leg moves; green ticks for both IMUs.
2. **Stand still (3 s):** progress ring; sets the standing zero (knee angle = 0°).
3. **Bend check:** "Bend the knee slowly". The angle should rise smoothly past 60°; pass/fail shown.
Saves calibration to the session.

### 3.4 Live session (hero screen)
Layout (desktop, 12-column grid):
- **Top bar:** patient code · affected side · session timer · REC dot · connection · battery.
- **Left (5 cols):** big **semicircular knee dial** (0 to 90°+, target band shaded, hyperextension zone in amber below 0°) with the live number inside; under it, a **simple 2-segment leg drawing** (thigh + shank SVG) that bends with the data.
- **Right (7 cols):** **live angle-vs-time chart** (last 10 s) with stance/swing shading and event markers (heel strike ▲, toe-off ▼, fault ●).
- **KPI row:** Cadence (steps/min) · Last peak swing flexion (°) · ROM (°) · Strides · Stiff-knee count · Hyperextension count.
- **Alert stack:** short toast when a fault fires ("Stiff knee: peak 31° < target 40°").
- **Controls:** Start/Pause/Stop, Mark event, Cue on/off. Stop opens the report.

### 3.5 Session report
- Header: patient, date, duration, device, calibration status.
- KPI cards with comparison to the patient's previous session (↑ / ↓).
- **Gait-cycle curve:** mean knee angle over 0 to 100% gait cycle with ±1 SD band; target line.
- **Per-stride trend:** peak swing flexion per stride, faults highlighted.
- Fault table (time, type, value).
- Therapist notes field.
- **Export:** PDF (print-styled page, "Save as PDF") and CSV (strides + raw samples).

### 3.6 Progress
Line charts across sessions: mean peak swing flexion, fault rate (%), cadence, ROM. Session list below.

### 3.7 Validation tool
- Select a recorded session.
- Import reference data: Kinovea CSV (time, angle) **or** manual goniometer entries (time, angle).
- Time alignment slider (offset in ms) with auto-align by cross-correlation.
- Results: **MAE, RMSE, max error, n**; scatter plot (brace vs reference) and error-over-time chart. Export results as CSV.

### 3.8 Device & diagnostics
Firmware version, battery %, packet rate (Hz), dropped packets, last error, raw live values, **Test cue** button, **Send targets** button, **Re-zero**.

---

## 4. Architecture

### 4.1 Tech stack
| Layer | Choice | Why |
|-------|--------|-----|
| Build | Vite + React + TypeScript (strict) | fast, standard, easy to deploy |
| UI kit | Tailwind CSS + shadcn/ui (Radix) + lucide-react icons | clean, accessible, professional look |
| Routing | React Router | simple |
| State | Zustand | small, fast for 50 Hz updates |
| Live charts | uPlot (canvas) | handles 50 Hz smoothly |
| Report charts | Recharts | nice static charts |
| Storage | Dexie (IndexedDB) | local, offline, large data |
| Validation | Zod | safe import of CSV/JSON |
| Bluetooth | Web Bluetooth API | no app install needed |
| Heavy maths | Web Worker | keeps UI smooth |
| PWA | vite-plugin-pwa | installable, works offline |
| Tests | Vitest + Testing Library + Playwright | unit + UI + end-to-end |
| Quality | ESLint + Prettier + Husky + lint-staged | consistent code |
| CI/CD | GitHub Actions → GitHub Pages | auto test + deploy on push |

### 4.2 Data flow
```
            ┌──────────── DataSource (interface) ────────────┐
            │  BleSource   │   MockSource   │  ReplaySource  │
            └──────┬──────────────┬─────────────────┬────────┘
                   ▼              ▼                 ▼
             packet bytes → parsePacket() → Sample {t, knee, thigh, shank, gyro, phase, events, fsr, flags}
                   ▼
           RingBuffer (last 30 s) ──► Live UI (dial, chart, KPIs)   [requestAnimationFrame, ~60 fps]
                   ▼
           Analysis Worker: stride segmentation, metrics, faults
                   ▼
           Session Recorder ──► IndexedDB (Dexie) ──► Report / Progress / Validation
```

### 4.3 Key rule
The **ESP32 is the source of truth for live cues** (low latency, works without a phone). The **app mirrors the same algorithms in TypeScript** to (a) analyse replays, (b) double-check firmware output, and (c) work fully in Demo mode.

### 4.4 Folder structure
```
smart-knee-orthosis/
├─ docs/
│  ├─ SOFTWARE_PLAN.md          (this file)
│  ├─ PROTOCOL.md               (BLE contract, generated from Section 5)
│  └─ protocol-vectors.json     (byte-level test packets)
├─ firmware/                    (ESP32 code – hardware track; dummy sketch first)
├─ src/
│  ├─ app/                      (router, layout, providers, theme)
│  ├─ components/ui/            (shadcn components)
│  ├─ components/               (KneeDial, LegFigure, LiveChart, KpiCard, StatusBar …)
│  ├─ features/
│  │  ├─ connect/  calibrate/  live/  report/  progress/  patients/  validate/  device/  settings/
│  ├─ core/
│  │  ├─ protocol/  (packet.ts, commands.ts, constants.ts)
│  │  ├─ sources/   (DataSource.ts, BleSource.ts, MockSource.ts, ReplaySource.ts)
│  │  ├─ analysis/  (filters.ts, gaitEvents.ts, strides.ts, faults.ts, gaitCycle.ts, validation.ts)
│  │  ├─ buffer/    (RingBuffer.ts)
│  │  └─ workers/   (analysis.worker.ts)
│  ├─ data/        (db.ts – Dexie schema, repositories)
│  ├─ store/       (Zustand stores: connection, session, patients, settings)
│  └─ lib/         (utils, formatters, csv)
├─ tests/e2e/      (Playwright)
└─ .github/workflows/ci.yml
```

---

## 5. BLE protocol contract (v2.0) – shared with hardware

**This is the contract between your firmware and the app. Freeze it on Day 1.**
All values little-endian. Packet = **20 bytes** (fits the default BLE payload, no MTU change needed).

### 5.1 GATT layout
| Item | UUID | Properties |
|------|------|-----------|
| Service | `6e400001-b5a3-f393-e0a9-e50e24dcca9e` | – |
| Data | `6e400003-b5a3-f393-e0a9-e50e24dcca9e` | Notify, 50 Hz |
| Control | `6e400002-b5a3-f393-e0a9-e50e24dcca9e` | Write |
| Status | `6e400004-b5a3-f393-e0a9-e50e24dcca9e` | Read + Notify, 1 Hz |

Device name: `SKO-Brace-XXXX` (last 4 hex of MAC).

### 5.2 Data packet (20 bytes)
| Offset | Type | Field | Unit / meaning |
|--------|------|-------|----------------|
| 0 | u16 | `seq` | packet counter (wraps at 65535) |
| 2 | u32 | `t_ms` | ms since boot |
| 6 | i16 | `knee_cdeg` | knee flexion, 0.01° (flexion +, hyperextension −) |
| 8 | i16 | `thigh_cdeg` | thigh sagittal angle, 0.01° |
| 10 | i16 | `shank_cdeg` | shank sagittal angle, 0.01° |
| 12 | i16 | `shank_gyro_ddps` | shank sagittal angular velocity, 0.1 °/s |
| 14 | u8 | `phase` | 0 unknown, 1 stance, 2 swing |
| 15 | u8 | `events` | bit0 heel strike, bit1 toe-off, bit2 stiff-knee cue fired, bit3 hyperextension cue fired |
| 16 | u8 | `fsr_heel` | 0–255 (0 if not fitted) |
| 17 | u8 | `fsr_fore` | 0–255 (0 if not fitted) |
| 18 | u8 | `flags` | bit0 calibrated, bit1 FSR fitted, bit2 thigh IMU error, bit3 shank IMU error, bit4 cue enabled |
| 19 | u8 | `battery_pct` | 0–100 |

### 5.3 Control commands (write: first byte = opcode)
| Opcode | Name | Payload |
|--------|------|---------|
| `0x01` | START_STREAM | – |
| `0x02` | STOP_STREAM | – |
| `0x10` | CALIBRATE_STANDING | – (device averages 3 s, sets zero) |
| `0x20` | SET_TARGETS | i16 swing_min_cdeg, i16 hyper_limit_cdeg, u8 cue_mode (0 off, 1 vib, 2 audio, 3 both), u8 intensity (1–3) |
| `0x30` | TEST_CUE | u8 type (1 vib, 2 audio) |
| `0x40` | SET_RATE | u8 hz (25 / 50 / 100) |

### 5.4 Status (UTF-8 JSON, ≤ 100 bytes)
`{"fw":"1.0.0","bat":87,"cal":1,"hz":50,"err":0}`

### 5.5 Test vectors
`docs/protocol-vectors.json` holds at least 6 hex packets with the expected decoded values (normal walking, swing peak, hyperextension, IMU error flag, FSR fitted, seq wrap). **Both firmware and app must pass these.**

---

## 6. Algorithms (same logic in firmware and in TypeScript)

1. **Segment angles:** complementary filter per IMU: `angle = α·(angle + gyro·dt) + (1−α)·accAngle`, α = 0.98, at 100 Hz on the ESP32.
2. **Knee angle:** `knee = thigh − shank − zeroOffset` (zero set during standing calibration). Flexion positive.
3. **Gait events (shank gyro):**
   - mid-swing = positive gyro peak above an adaptive threshold (≥ 50% of the running median of recent peaks, minimum 100 °/s)
   - toe-off = negative minimum just before mid-swing
   - heel strike = first negative minimum after mid-swing
   - refractory period 300 ms; optional FSR confirmation if fitted
4. **Stride metrics** (heel strike to heel strike): stride time, cadence (steps/min = 120 / stride time, one-leg sensing), peak swing flexion, minimum stance angle, ROM, stance %, swing %.
5. **Faults:**
   - **Stiff knee:** peak swing flexion < patient target → cue at the next heel strike
   - **Hyperextension:** knee < limit during stance for > 40 ms → immediate cue; hysteresis 2° to avoid chatter
6. **Gait-cycle curve:** resample each stride to 101 points (0 to 100%), compute mean ± SD.
7. **Validation:** align brace and reference by cross-correlation, then MAE, RMSE, max error.

Every function is pure and unit-tested with synthetic signals from `MockSource`.

---

## 7. Data model (IndexedDB via Dexie)

```ts
Patient   { id, code, side: 'L'|'R', notes, targets: { swingMinDeg, hyperLimitDeg, cueMode, intensity }, createdAt }
Session   { id, patientId, startedAt, endedAt, source: 'ble'|'demo'|'replay', fw, calibration, targetsUsed, summary, notes }
Stride    { id, sessionId, idx, tStart, tEnd, peakSwingDeg, minStanceDeg, romDeg, cadence, stancePct, faults: string[] }
SampleChunk { id, sessionId, idx, data: Int16Array/ArrayBuffer }   // raw packets in 10 s chunks
ValidationRun { id, sessionId, refSource, offsetMs, mae, rmse, maxErr, n, createdAt }
```
Settings are stored in localStorage (theme, units, last device). Export/import of all data as one JSON file; "Delete all data" with confirmation.

---

## 8. Quality, testing and engineering practice

- **TypeScript strict**; no `any` in `core/`.
- **Unit tests (Vitest):** packet parser (all test vectors), command encoder, filters, gait events, stride metrics, faults, gait-cycle resampling, validation maths. Target ≥ 80% coverage in `core/`.
- **Component tests:** KneeDial, LiveChart, KpiCard render correct states.
- **E2E (Playwright, Demo mode):** connect demo → calibrate → live session 20 s → stop → report shows strides → export CSV.
- **CI (GitHub Actions):** install → lint → typecheck → unit tests → build → deploy to GitHub Pages on `main`.
- **Git:** feature branches, small PRs, Conventional Commits (`feat:`, `fix:`, `test:`), PR template with screenshots.
- **Performance:** ring buffer (no array growth), chart redraw on `requestAnimationFrame`, analysis in a Web Worker, React memo for heavy components.
- **Error handling:** BLE disconnect → banner + auto-reconnect (3 tries) and recording continues on reconnect; bad packets counted, never thrown to UI.

---

## 9. Definition of Done (for the review)

- [ ] Demo mode works end-to-end with no hardware
- [ ] Real brace connects, streams at ~50 Hz, drop rate < 2%
- [ ] Calibration wizard sets zero; knee reads ~0° standing
- [ ] Live screen shows angle, phase, cadence, ROM, faults correctly
- [ ] Session saves, report opens, PDF + CSV export work
- [ ] Progress view shows ≥ 2 sessions
- [ ] Validation tool gives MAE/RMSE for at least one recorded session
- [ ] All tests green in CI; app live on GitHub Pages
- [ ] Screenshots captured for the report and PPT

---

## 10. Schedule (software, day by day)

| Day | Date | Software work | Output |
|-----|------|---------------|--------|
| 1 | 9 Dec | Phase 0 setup + Phase 1 protocol, sources, demo data | Repo, CI, parser + tests, MockSource |
| 2 | 10 Dec | Phase 2 algorithms + tests | `core/analysis` complete |
| 3 | 11 Dec | Phase 3 design system + app shell + navigation | Themed layout, all routes stubbed |
| 4 | 12 Dec | Phase 4 live session (dial, leg, chart) | Live screen on demo data |
| 5 | 13 Dec | Phase 4 cont. (KPIs, alerts, controls, recorder) | Full live session |
| 6 | 14 Dec | Phase 5 BLE source, device page, calibration wizard | Connects to dummy firmware |
| 7 | 15 Dec | Phase 6 storage, patients, sessions | Saved sessions + patient targets |
| 8 | 16 Dec | Phase 6 cont. session report + PDF/CSV export | Report page |
| 9 | 17 Dec | Phase 6 cont. progress view, replay | Progress charts |
| 10 | 18 Dec | Phase 7 validation tool | MAE/RMSE page |
| 11 | 19 Dec | Integration with real brace; tune thresholds | Real data flowing |
| 12 | 20 Dec | Volunteer recordings (normal / stiff-knee / hyperextension) | Recorded sessions |
| 13 | 21 Dec | Validation runs vs goniometer/Kinovea | Accuracy numbers |
| 14 | 22 Dec | Phase 8 polish, accessibility, PWA, E2E, deploy | Release candidate |
| 15 | 23 Dec | Code freeze, demo script, screenshots | v1.0 tag |

---

## 11. Hardware track (side by side) and hand-off points

| Day | Hardware task | Hand-off to software |
|-----|---------------|----------------------|
| 1–2 | Parts check; ESP32 blink; read one MPU6050 over I²C | – |
| 3–4 | Two MPU6050 on one bus (AD0 high on shank = 0x69); complementary filter; print angles on Serial | Serial log file for ReplaySource |
| 5–6 | **Dummy BLE firmware** sending protocol v2.0 packets (sine-wave knee angle) | **App connects on Day 6** |
| 7–8 | Real angles + gait events in firmware, sent over BLE | Real packets in Device page |
| 9–10 | Mount IMUs on brace shells; vibration motor + driver; buzzer; SET_TARGETS + TEST_CUE | Cues work from app |
| 11 | Battery + charger; enclosure; full integration | Integration test |
| 12–13 | Volunteer recordings; goniometer + phone video for Kinovea | Validation data |

Rule: **if hardware is late, software never waits.** Demo mode and ReplaySource cover everything.

---

## 12. Claude Code prompts (copy-paste, in order)

> Run each prompt in Claude Code from the repo root. After each one: run the tests, check the app with `npm run dev`, commit.

### Prompt 0 – Project setup
```
Read docs/SOFTWARE_PLAN.md fully. Set up the project exactly as Sections 4.1 and 4.4 describe:
- Vite + React + TypeScript (strict), Tailwind CSS, shadcn/ui, lucide-react, React Router, Zustand, uPlot, Recharts, Dexie, Zod, vite-plugin-pwa.
- ESLint + Prettier + Husky + lint-staged; Vitest + Testing Library; Playwright.
- GitHub Actions CI (lint, typecheck, test, build) and deploy to GitHub Pages on main (set Vite base path for Pages).
- Create the folder structure from Section 4.4 with placeholder index files.
- Add the design tokens from Section 2.3 to Tailwind and CSS variables (light + dark), Inter font, tabular numbers utility.
- Create CLAUDE.md at the repo root summarising: stack, folder rules, coding standards (Section 8), and "always read docs/SOFTWARE_PLAN.md before a task".
Make `npm run dev`, `npm test`, `npm run build` all work. Show me the file tree and the commands at the end.
```

### Prompt 1 – Protocol, data sources, demo data
```
Read docs/SOFTWARE_PLAN.md Sections 4.2, 5 and 6. Implement:
1. docs/PROTOCOL.md from Section 5 and docs/protocol-vectors.json with at least 6 hex test packets and expected decoded values (cases in 5.5).
2. src/core/protocol: constants.ts (UUIDs, opcodes, flags), packet.ts (parsePacket(DataView) -> Sample, with validation, never throws), commands.ts (encoders for every Control opcode).
3. src/core/buffer/RingBuffer.ts (fixed size, typed arrays, last 30 s at 50 Hz).
4. src/core/sources: DataSource interface (connect, disconnect, onSample, onStatus, send, state), MockSource (realistic 50 Hz gait with selectable patterns: normal, stiff-knee, hyperextension, mixed; cadence ~80-100 steps/min; noise; emits events and phases), ReplaySource (plays a saved session or CSV at 1x/2x).
5. Unit tests: every test vector, command encoding, ring buffer wrap, MockSource produces strides with the right patterns.
All tests must pass.
```

### Prompt 2 – Analysis algorithms
```
Read docs/SOFTWARE_PLAN.md Section 6. Implement pure TypeScript functions in src/core/analysis:
filters.ts (complementary filter), gaitEvents.ts (adaptive shank-gyro event detection with refractory period, optional FSR confirm), strides.ts (segmentation + metrics: stride time, cadence, peak swing flexion, min stance angle, ROM, stance %, swing %), faults.ts (stiff-knee and hyperextension rules with hysteresis and 40 ms persistence), gaitCycle.ts (resample strides to 101 points, mean +/- SD), validation.ts (cross-correlation alignment, MAE, RMSE, max error).
Add src/core/workers/analysis.worker.ts that takes samples and returns strides, faults and running KPIs.
Write thorough unit tests using MockSource signals (normal vs stiff-knee vs hyperextension must be told apart correctly). Report coverage for src/core (target >= 80%).
```

### Prompt 3 – Design system and app shell
```
Read docs/SOFTWARE_PLAN.md Sections 2 and 3. Build a professional app shell:
- Layout with a left sidebar (Home, Patients, Live Session, Progress, Validate, Device, Settings) and a top status bar (patient, session timer, REC indicator, connection state, battery) that is always visible.
- Routes from Section 3 with polished placeholder pages (title, short description, empty states with icons).
- Light/dark theme toggle; responsive down to tablet width; visible focus states; keyboard navigation.
- Reusable components: StatusBadge (icon + text), KpiCard (value, unit, label, trend arrow), PageHeader, EmptyState, ConfirmDialog.
- "Unsupported browser" screen when navigator.bluetooth is missing (Demo mode still allowed).
Follow the design tokens exactly. Aim for the look of a modern clinical SaaS dashboard. Show screenshots via Playwright of Home in light and dark mode.
```

### Prompt 4 – Live session screen
```
Read docs/SOFTWARE_PLAN.md Section 3.4. Build /session/live using MockSource first:
- KneeDial: semicircular SVG gauge (-10 to 100 deg), target band shaded green, hyperextension zone amber below the limit, large live value in the centre (tabular numbers), smooth animation.
- LegFigure: simple 2-segment thigh/shank SVG that bends with the live angle, affected side label.
- LiveChart (uPlot): last 10 s knee angle, stance/swing background shading, heel-strike/toe-off markers, fault dots, target line.
- KPI row: cadence, last peak swing flexion, ROM, strides, stiff-knee count, hyperextension count.
- Alert toasts for faults with the actual values; Start/Pause/Stop, Mark event, Cue on/off; Space = start/stop.
- Session recorder that stores raw samples in 10 s chunks and strides as they complete (in memory for now).
Keep it at 60 fps: ring buffer + requestAnimationFrame, analysis in the worker. Add component tests for KneeDial and KpiCard.
```

### Prompt 5 – Bluetooth, device page, calibration
```
Read docs/SOFTWARE_PLAN.md Sections 3.3, 3.8 and 5. Implement:
- BleSource using Web Bluetooth (filter by service UUID / name prefix SKO-Brace), subscribe to Data notifications, read+subscribe Status, write Control commands; auto-reconnect 3 tries; drop counter from seq gaps; packet rate meter.
- Home: Connect brace / Try demo mode buttons and a device card.
- /device: firmware, battery, rate, dropped packets, last error, raw live values, Test cue, Send targets, Re-zero.
- /calibrate: 3-step wizard (sensor check, stand still 3 s with progress ring -> send CALIBRATE_STANDING, bend check pass/fail) that works with both BLE and demo sources.
- Also create firmware/dummy_ble/dummy_ble.ino for ESP32 (Arduino BLE) that advertises SKO-Brace-XXXX and streams protocol v2.0 packets at 50 Hz with a synthetic gait (sine-like knee angle, phases, events, battery), and handles the Control opcodes (log to Serial). It must pass docs/protocol-vectors.json logic.
```

### Prompt 6 – Storage, patients, reports, progress
```
Read docs/SOFTWARE_PLAN.md Sections 3.2, 3.5, 3.6 and 7. Implement:
- Dexie schema and repositories for Patient, Session, Stride, SampleChunk, ValidationRun.
- /patients: table, search, create/edit dialog with code, side, notes and targets (defaults from 3.2); selecting a patient sends SET_TARGETS when connected.
- Persist live sessions on Stop; ReplaySource can replay any saved session.
- /session/:id report: header, KPI cards with change vs previous session, gait-cycle mean +/- SD chart with target line, per-stride peak swing flexion chart, fault table, notes; print stylesheet for clean A4 PDF; CSV export (strides and raw samples).
- /progress/:pid: trends across sessions (peak swing flexion, fault %, cadence, ROM) + session list.
- /settings: export all data as JSON, import, delete all (with confirm).
Add Playwright E2E: demo connect -> calibrate -> 20 s live -> stop -> report shows strides -> CSV downloads.
```

### Prompt 7 – Validation tool
```
Read docs/SOFTWARE_PLAN.md Section 3.7. Build /validate:
- Pick a saved session; import a Kinovea CSV (time, angle) or enter goniometer readings manually (time, angle) in an editable table; validate input with Zod.
- Auto-align by cross-correlation plus a manual offset slider (ms).
- Show MAE, RMSE, max error and n as KPI cards; scatter plot (brace vs reference with y=x line) and error-over-time chart.
- Save the run as ValidationRun and export results as CSV.
Unit-test the maths with known synthetic data (e.g., constant 2 deg offset must give MAE 2.0).
```

### Prompt 8 – Polish and release
```
Read docs/SOFTWARE_PLAN.md Sections 1.4, 8 and 9. Do a release pass:
- Accessibility audit (contrast, labels, focus order, aria-live for alerts), fix issues.
- Loading, empty, error and disconnected states on every page.
- PWA manifest and icons; offline load; app name "Smart Knee Orthosis".
- Performance check at 50 Hz for 10 minutes (no memory growth); fix leaks.
- README with screenshots, features, setup, browser support, architecture diagram and protocol summary.
- Make sure CI is green and the GitHub Pages deploy works. Tag v1.0.0.
Give me a checklist of the Definition of Done items with pass/fail.
```

---

## 13. Demo script for the review (3 minutes)

1. **Home:** "No app install. Open the link in Chrome, connect the brace."
2. **Patient:** select `P-001`, show targets (swing ≥ 40°, hyperextension limit 0°).
3. **Calibrate:** stand still → zero → bend check passes.
4. **Live:** walk normally (green), then walk stiff-knee → brace vibrates, alert appears; lock the knee back → hyperextension cue.
5. **Stop → Report:** gait-cycle curve, fault table, export PDF.
6. **Validation:** show MAE / RMSE vs goniometer/Kinovea.

---

## 14. Risks and fallbacks

| Risk | Fallback |
|------|----------|
| Hardware late | Demo mode + ReplaySource; dummy BLE firmware on bare ESP32 |
| Web Bluetooth blocked on a lab PC | Use your laptop/Android phone in Chrome; or USB Serial (Web Serial) as a backup source |
| Noisy gait events on real data | Tune thresholds with recorded sessions in ReplaySource; enable FSR confirmation |
| Time pressure | Cut order: Progress view → Validation UI polish → dark mode (keep Live, Calibration, Report) |
| Demo-day connection issue | Pre-recorded session ready to replay in the app |
