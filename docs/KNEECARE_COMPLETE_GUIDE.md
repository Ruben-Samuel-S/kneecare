# KNEECARE: the complete guide

**Software from A to Z, and how to link it with the ESP32 brace.**

This guide is written so that you can finish the project on your own. Everything you need is in
this repository: the app, the brace firmware and this document.

| Part                                          | What it covers                                       | When you need it         |
| --------------------------------------------- | ---------------------------------------------------- | ------------------------ |
| [A](#part-a-the-software-from-a-to-z)         | What the app does, how it is built, how to change it | Viva, report, changes    |
| [B](#part-b-how-brace-and-app-talk)           | The Bluetooth contract between brace and app         | Viva, debugging          |
| [C](#part-c-the-hardware)                     | Parts, wiring, power, mounting, safety               | Building the brace       |
| [D](#part-d-vs-code-and-platformio)           | VS Code + PlatformIO, uploading the firmware         | First day with the ESP32 |
| [E](#part-e-link-the-hardware-step-by-step)   | Nine steps from a bare ESP32 to a walking test       | **The main job**         |
| [F](#part-f-when-something-does-not-work)     | Problems, causes and fixes                           | When stuck               |
| [G](#part-g-tuning-on-the-real-leg)           | Which number to change, and why                      | After the first walk     |
| [H](#part-h-validation-and-the-final-review)  | Accuracy test, checklist, demo plan                  | Before the review        |
| [I](#part-i-working-without-claude)           | Saving, publishing, getting help                     | From now on              |
| [Appendix](#appendix-the-complete-esp32-code) | The complete ESP32 code                              | Reference                |

> **What is tested and what is not.** The app is finished and live. The ESP32 firmware in this guide
> compiles for the ESP32 DevKit V1, and its logic was tested on a PC against the app's own code
> ([results](#d6-what-was-already-tested)). It has **not yet run on a real board**, because none was
> available. Part E finds hardware problems one at a time, so follow its order.

**The three links to remember**

- Live app: <https://ruben-samuel-s.github.io/kneecare/>
- Code: <https://github.com/Ruben-Samuel-S/kneecare>
- Firmware project: the folder `firmware/brace` in this repository

---

# Part A: The software from A to Z

## A1. What it is

KNEECARE is a web app that shows what the knee does while a person walks. The brace measures, the
app shows, records and explains.

```text
  BRACE (on the leg)                               APP (laptop or Android phone)
  ┌──────────────────────────────┐                ┌────────────────────────────────┐
  │ Thigh sensor ─┐              │                │ Live knee angle and chart      │
  │               ├─► ESP32 ─────┼── Bluetooth ──►│ Strides, cadence, faults       │
  │ Shank sensor ─┘     │        │   50 packets/s │ Saved sessions and PDF reports │
  │                     ▼        │                │ Progress, validation           │
  │          motor and buzzer    │◄── targets ────│ Patient targets, set zero      │
  └──────────────────────────────┘                └────────────────────────────────┘
```

- The **brace decides about the cues by itself**. It vibrates even if the app is closed.
- The app does the same calculations again for its charts and reports.
- There is **no server and no login**. All data stays in the browser on that one device.

## A2. The two faults it detects

| Fault          | Rule                                                                  | What the brace does                    |
| -------------- | --------------------------------------------------------------------- | -------------------------------------- |
| Stiff knee     | In swing the knee bends less than the patient's target (default 40°)  | One long pulse at the next heel strike |
| Hyperextension | In stance the knee is below the limit (default 0°) for at least 40 ms | Two short pulses, immediately          |

## A3. The screens

| Screen       | What you do there                                                                        |
| ------------ | ---------------------------------------------------------------------------------------- |
| Home         | **Connect brace** or **Try demo mode**, and this week's numbers                          |
| Patients     | Add a patient by code (`P-001`, never a name), side, targets and cue type                |
| Calibrate    | Three steps: sensors move, stand still 3 s, bend past 60°                                |
| Live Session | Knee dial, leg drawing, 10 s chart, cadence, ROM, faults; Start, Pause, Stop, Mark event |
| Report       | Opens after Stop: key numbers, average gait cycle, faults, notes, PDF and CSV            |
| Progress     | One patient's sessions over time                                                         |
| Validate     | Brace against Kinovea or goniometer: MAE, RMSE, max error, R²                            |
| Device       | Packet rate, dropped packets, raw values, test cue, send targets, re-zero                |
| Settings     | Theme, **Export** and **Import** (backup), storage protection, delete everything         |

## A4. Run it

**The easy way:** open the live link in **Chrome or Edge** on a laptop or Android phone. After the
first visit it also works offline.

**On your laptop, for development** (needs [Node.js](https://nodejs.org) 20.19 or newer):

```powershell
cd "D:\6th Sem PBL\AT PBL Software"
```

```powershell
npm install
```

```powershell
npm run dev
```

Then open <http://localhost:5173>. Stop it with `Ctrl + C`.

> The live link and `localhost:5173` keep **separate data**, and so does every browser. Pick one
> address on one laptop for your real recordings. **Settings → Export / Import** moves data across.

Bluetooth works in Chrome and Edge on Windows, macOS and Android. It does **not** work in Firefox,
Safari or any browser on an iPhone or iPad. That is a limit of those browsers, not of the app.

## A5. How it is built

| Tool                       | Job                                                           |
| -------------------------- | ------------------------------------------------------------- |
| React 19 + TypeScript      | The screens, with strict type checking                        |
| Vite 8                     | Development server and build                                  |
| Tailwind CSS 4 + shadcn/ui | Look and basic parts such as buttons and dialogs              |
| Zustand                    | Shared state: connection, session, settings                   |
| uPlot and Recharts         | Fast live chart, and report charts                            |
| Web Bluetooth              | Talks to the brace directly from the browser                  |
| Web Worker                 | Runs the gait analysis beside the screen, so nothing stutters |
| Dexie (IndexedDB)          | Stores patients and sessions in the browser                   |
| Zod                        | Checks data from outside before it is used                    |
| vite-plugin-pwa            | Offline use and installing as an app                          |
| Vitest and Playwright      | Automatic tests                                               |
| GitHub Actions + Pages     | Tests every push and publishes the app                        |

### The way of one sample

```text
ESP32 packet (20 bytes)
   │  src/core/sources/BleSource.ts      receives it, reconnects by itself (3 tries)
   ▼
Decoder                                  src/core/protocol: checks it, counts bad and lost packets
   │
   ├─► Ring buffer (last 30 s) ─► dial, leg and live chart, redrawn once per screen frame
   ├─► Analysis worker ─► gait events, strides, faults ─► key numbers and alerts
   └─► Recorder ─► database, when you press Stop ─► Report, Progress, Validate
```

### Where to find things

| Folder                | Contents                                                                                   |
| --------------------- | ------------------------------------------------------------------------------------------ |
| `src/features/`       | One folder per screen                                                                      |
| `src/components/`     | Shared parts: knee dial, leg figure, live chart, cards                                     |
| `src/core/`           | The heart, without any screen code: `protocol`, `sources`, `analysis`, `buffer`, `workers` |
| `src/data/`           | Database tables, saving, backup                                                            |
| `src/store/`          | Connection, session and settings; `liveHub.ts` ties everything together                    |
| `tests/`              | Browser tests                                                                              |
| `docs/`               | Plan, Bluetooth protocol, screenshots, this guide                                          |
| `firmware/brace/`     | **The ESP32 firmware for the real brace**                                                  |
| `firmware/dummy_ble/` | An older Arduino test sketch; the `simulator` build below replaces it                      |

## A6. The calculations

The ESP32 and the app use the same rules (plan, Section 6).

1. **Segment angle.** Each sensor has a gyroscope (fast, but drifts) and an accelerometer (no drift,
   but disturbed by every step). The _complementary filter_ mixes them 100 times a second:
   `angle = a × (angle + gyro × time) + (1 − a) × accelerometer angle`
2. **Knee angle** = thigh angle − shank angle − standing zero. Bending is positive, hyperextension
   negative.
3. **Gait events** from the shank gyroscope:
   - _mid-swing:_ the big positive peak, above 100 °/s and above half of the usual peak
   - _toe-off:_ the lowest point just before it
   - _heel strike:_ the first low point after it
4. **Stride** = heel strike to heel strike. Strides shorter than 0.5 s or longer than 2.5 s do not count.
   Cadence = 120 ÷ stride time, because one leg is measured.
5. **Faults:** the two rules in A2.
6. **Average gait cycle:** each stride is stretched to 0 to 100 % (101 points), then averaged.
7. **Validation:** the brace and reference curves are lined up in time, then MAE, RMSE, largest error
   and R² are calculated.

## A7. What is stored

| Table            | Contents                                                              |
| ---------------- | --------------------------------------------------------------------- |
| `patients`       | Code, side, targets, notes                                            |
| `sessions`       | Start, end, device, calibration, targets used, summary, faults, notes |
| `strides`        | Every stride with its numbers                                         |
| `sampleChunks`   | The original 20-byte packets in 10 s blocks                           |
| `validationRuns` | Results of accuracy tests                                             |

**Back up after every recording day:** Settings → **Export**. Clearing the browser's site data deletes
everything.

## A8. Tests

| Command                | What it checks                                     |
| ---------------------- | -------------------------------------------------- |
| `npm test`             | More than 400 unit and component tests             |
| `npm run test:e2e`     | The app in a real browser, including accessibility |
| `npm run test:pages`   | The published build: install, offline, update      |
| `npm run lint`         | Code rules                                         |
| `npm run typecheck`    | Types                                              |
| `npm run format:check` | Layout of the files                                |

GitHub runs all of them on every push. Plug the laptop in first: on battery they are much slower and can
fail only because of a time limit.

## A9. Known limits, for honest answers in the viva

- Only one leg is measured, so there is no left/right symmetry.
- It is a prototype for healthy volunteers, not a medical device.
- No cloud: data does not sync between devices. That was a decision for privacy.
- All screenshots and numbers so far come from **simulated** walking. Real accuracy comes from Part H.

---

# Part B: How brace and app talk

The full contract is [PROTOCOL.md](PROTOCOL.md). **Do not change it on one side only.** If the ESP32
follows it, the app works with no change at all.

## B1. Bluetooth services

The brace advertises as `SKO-Brace-XXXX`, where XXXX comes from the board's own number.

| Item    | UUID                                   | Direction                                     |
| ------- | -------------------------------------- | --------------------------------------------- |
| Service | `6e400001-b5a3-f393-e0a9-e50e24dcca9e` | Must be advertised, or the app cannot find it |
| Control | `6e400002-b5a3-f393-e0a9-e50e24dcca9e` | App → brace: commands                         |
| Data    | `6e400003-b5a3-f393-e0a9-e50e24dcca9e` | Brace → app: 50 packets a second              |
| Status  | `6e400004-b5a3-f393-e0a9-e50e24dcca9e` | Brace → app: once a second                    |

## B2. The data packet: exactly 20 bytes, low byte first

| Bytes | Field           | Type | Example: 62.34° in swing                                               |
| ----: | --------------- | ---- | ---------------------------------------------------------------------- |
|   0–1 | Packet number   | u16  | +1 each time; gaps = lost packets                                      |
|   2–5 | Time in ms      | u32  | since power-on                                                         |
|   6–7 | Knee angle      | i16  | 6234 (0.01° steps)                                                     |
|   8–9 | Thigh angle     | i16  | 1105                                                                   |
| 10–11 | Shank angle     | i16  | −5129                                                                  |
| 12–13 | Shank gyro      | i16  | 3125 (0.1 °/s steps)                                                   |
|    14 | Phase           | u8   | 0 unknown, 1 stance, 2 swing                                           |
|    15 | Events          | bits | 1 heel strike, 2 toe-off, 4 stiff-knee cue, 8 hyperextension cue       |
|    16 | Heel sensor     | u8   | 0 if not fitted                                                        |
|    17 | Forefoot sensor | u8   | 0 if not fitted                                                        |
|    18 | Flags           | bits | 1 calibrated, 2 foot sensors, 4 thigh error, 8 shank error, 16 cues on |
|    19 | Battery         | u8   | 0–100 %                                                                |

## B3. Commands from the app

| Bytes                                          | Meaning                             | When the app sends it              |
| ---------------------------------------------- | ----------------------------------- | ---------------------------------- |
| `01`                                           | Start sending                       | Right after connecting             |
| `02`                                           | Stop sending                        | Disconnect                         |
| `10`                                           | Stand still: average 3 s, use as 0° | Calibrate step 2, Device → Re-zero |
| `20` + swing target, limit, cue type, strength | New targets                         | Connect, patient change            |
| `30 01` / `30 02`                              | Test vibration / test sound         | Device → Test cue                  |
| `40` + 25, 50 or 100                           | Packets per second                  | Not used by the app's screens      |

## B4. Status

`{"fw":"1.0.0","bat":87,"cal":1,"hz":50,"err":0}`: firmware, battery, calibrated, rate, error.

In this firmware `err` is a sum: **1** thigh sensor missing, **2** shank sensor missing, **4** gyro zero not
found yet (keep the brace still). The app does not display this number. Type `s` in the Serial Monitor
to read it. The app does show both sensor errors: Device → Raw live values → Flags.

---

# Part C: The hardware

## C1. Parts

| Part                               | Qty | Note                                                              |
| ---------------------------------- | --: | ----------------------------------------------------------------- |
| ESP32 DevKit V1 (30 pins)          |   1 | Any classic ESP32 board works; not ESP32-S2 (it has no Bluetooth) |
| MPU6050 board (GY-521)             |   2 | Thigh and shank                                                   |
| Coin vibration motor, 3 V          |   1 |                                                                   |
| NPN transistor 2N2222 or S8050     |   1 | Not BC547: its 100 mA limit is too close to the motor current     |
| Diode 1N4148 or 1N4007             |   1 | Across the motor                                                  |
| Resistors 1 kΩ, 10 kΩ              | 1+1 | Transistor base, base to GND                                      |
| Resistors 100 kΩ                   |   2 | Battery measurement                                               |
| Capacitors 100 µF, 100 nF          | 1+1 | 3V3 to GND near the ESP32; battery measuring pin to GND           |
| Piezo buzzer                       |   1 |                                                                   |
| LiPo 503450, 1000 mAh              |   1 | With its protection circuit                                       |
| TP4056 charger **with protection** |   1 | The type with six pads, including OUT+ and OUT−                   |
| MT3608 step-up module              |   1 | Makes 5 V from the battery                                        |
| Slide switch                       |   1 | Between charger and step-up module                                |
| FSR 402 foot sensors + 10 kΩ       |   2 | Optional                                                          |

You also need a **USB data cable** (some cables only charge), a multimeter and a breadboard.

## C2. Wiring

| From                     | To                        | Note                                   |
| ------------------------ | ------------------------- | -------------------------------------- |
| Thigh MPU6050 VCC, GND   | ESP32 **3V3**, GND        | Use 3V3, not 5 V                       |
| Thigh MPU6050 SDA, SCL   | GPIO **21**, GPIO **22**  |                                        |
| Thigh MPU6050 AD0        | GND                       | Address 0x68                           |
| Shank MPU6050 VCC, GND   | ESP32 **3V3**, GND        |                                        |
| Shank MPU6050 SDA, SCL   | GPIO **21**, GPIO **22**  | The same two wires as the thigh sensor |
| Shank MPU6050 AD0        | **3V3**                   | Address 0x69: this makes it "shank"    |
| GPIO **25**              | 1 kΩ → transistor base    | Motor, see below                       |
| GPIO **26**              | Buzzer +                  | Buzzer − to GND                        |
| GPIO **35**              | Middle of 100 kΩ + 100 kΩ | Battery, optional                      |
| GPIO **34**, GPIO **32** | Heel and forefoot sensor  | Optional                               |

INT, XDA and XCL on the sensors stay empty.

```text
SENSORS (one shared bus)

  3V3 ───┬───────────────┬──────────── AD0 of the SHANK sensor
         │ VCC           │ VCC
     ┌───┴─────┐     ┌───┴─────┐
     │ THIGH   │     │ SHANK   │
     │ MPU6050 │     │ MPU6050 │
     │ AD0─GND │     │ AD0─3V3 │
     └─┬──┬──┬─┘     └─┬──┬──┬─┘
  GND ─┴──┼──┼─────────┴  │  │
  21  SDA ┴──┼────────────┘  │
  22  SCL ───┴───────────────┘


VIBRATION MOTOR

  3V3 ──────┬────────────┐
            │            │ ◄ the side with the stripe
         [motor]      [diode]
            │            │
            └─────┬──────┘
                  │
              collector
  GPIO 25 ── 1 kΩ ──┬── base       transistor 2N2222
                    │   emitter ── GND
                  10 kΩ
                    │
                   GND


BATTERY MEASUREMENT (optional)

  battery + after the switch (up to 4.2 V)
        │
     100 kΩ
        ├───────────┬──── GPIO 35
     100 kΩ       100 nF
        │           │
       GND         GND


FOOT SENSOR (optional, one per pin)

  3V3 ── FSR ──┬── GPIO 34 (heel) or GPIO 32 (forefoot)
             10 kΩ
               │
              GND


POWER

  LiPo ── B+ B− [TP4056] OUT+ OUT− ── switch in the + wire ── [MT3608 set to 5.0 V] ── VIN and GND
```

The transistor's three legs are in a different order on 2N2222 and S8050, and even between makers. Check the data sheet
of your part, or use the transistor test of the multimeter.

**Why a transistor?** An ESP32 pin can safely give about 20 mA; the motor needs 60 to 100 mA. The diode
absorbs the voltage spike when the motor switches off.

**Active or passive buzzer?** Hold it on 3V3 for a second. A steady beep means _active_: set
`BUZZER_ACTIVE` to 1. Only a click means _passive_: leave it at 0. If an active buzzer draws more than
about 20 mA, drive it with a second transistor, like the motor.

## C3. Power: read this before connecting the battery

1. **Set the MT3608 first.** New modules can put out far more than 5 V, which destroys the ESP32. Connect
   only the battery side, measure the output and turn the small screw (often many turns) until it reads
   **5.0 V**. Then connect the ESP32.
2. **Never use USB and battery power together.** Switch the battery off before plugging in the USB cable.
3. **Check the charging current.** Most TP4056 modules charge with 1 A, which is a lot for a 1000 mAh cell.
   About 0.5 A is gentler: change the resistor marked R3 (Rprog, often 1.2 kΩ) to 2.4 kΩ, or follow the
   cell's data sheet.
4. **Never charge the brace while someone wears it.** Do not use a swollen, dented or hot cell. Glue
   and screws must not press on it.
5. Expect roughly four hours per charge. This is an estimate; measure yours.

**Do all of Part E up to step 6 with USB power only.** Add the battery at the end.

## C4. Mounting the sensors

Your CAD has a pod for each: thigh sensor about 135 mm above the joint, shank sensor about 187 mm below, both
on the outer (lateral) side.

- The boards must sit **flat and firmly**. A loose sensor is the most common cause of bad angles.
- The cable needs a slack loop behind the hinge so that bending does not pull on it.
- One printed arrow (X or Y) points along the leg, the other forward or backward.

Now tell the firmware how each board sits. In `include/config.h`, set the pair for thigh **and** shank. For a
board on the outer side with its **chip facing outward**:

| Leg   | Arrow pointing up the leg | `..._FORWARD` | `..._UP`     |
| ----- | ------------------------- | ------------- | ------------ |
| Right | Y                         | `AXIS_POS_X`  | `AXIS_POS_Y` |
| Right | X                         | `AXIS_NEG_Y`  | `AXIS_POS_X` |
| Left  | Y                         | `AXIS_NEG_X`  | `AXIS_POS_Y` |
| Left  | X                         | `AXIS_POS_Y`  | `AXIS_POS_X` |

If an arrow points **down** the leg, or the chip faces the leg, read the arrows yourself: `FORWARD` is the arrow
in the walking direction, `UP` the arrow toward the hip, and use the `NEG` version if the arrow points the
opposite way. Step 3 of Part E proves whether it is right. **Moving the brace to the other leg
needs this setting changed.**

## C5. Safety for the walking tests

- Only healthy volunteers who agreed. No patients: that needs ethics approval.
- Someone walks beside the volunteer. Clear floor, no stairs.
- Test the hinge stop and straps **without electronics** first.
- Stop if anything gets hot, smells or presses.
- No bare wires against skin. Close the pods before the brace goes on a leg.

---

# Part D: VS Code and PlatformIO

## D1. Install

1. [VS Code](https://code.visualstudio.com) and its extension **PlatformIO IDE**. Both are already on your
   laptop, together with the ESP32 tools.
2. The **USB driver** for your board. Look at the small chip near the USB socket: `CP2102` needs the Silicon Labs
   CP210x driver, `CH340` the WCH CH340 driver. Windows often installs it by itself: plug the board
   in and check that **Device Manager → Ports (COM & LPT)** shows a new COM port.

## D2. Open the project

VS Code → **File → Open Folder** → `D:\6th Sem PBL\AT PBL Software\firmware\brace`

Open exactly this folder, not the whole app, so that PlatformIO finds `platformio.ini`.

```text
firmware/brace/
├── platformio.ini          board and the two builds
├── include/
│   ├── config.h            ◄── YOUR SETTINGS: pins, mounting, what is fitted
│   ├── protocol.h          Bluetooth packet and commands (do not change)
│   ├── gait.h              filter, gait events, hyperextension rule
│   ├── brace_core.h        sensors in → angle, phase, cues, packet out
│   ├── mpu6050.h           reads the sensor
│   └── sim_imu.h           made-up walking for the simulator
└── src/main.cpp            tasks, Bluetooth, motor, buzzer, serial commands
```

## D3. The two builds

| Build       | Needs             | Use                                              |
| ----------- | ----------------- | ------------------------------------------------ |
| `simulator` | Only a bare ESP32 | Tests Bluetooth and the app before any soldering |
| `brace`     | Sensors connected | The real thing                                   |

Both use the same code. Only the sensor readings are made up in the simulator.

## D4. Upload

Click the **PlatformIO icon** (ant head) on the left → **Project Tasks** → `simulator` or `brace` → **General**:

- **Build** only compiles. The first time takes several minutes, later seconds.
- **Upload** compiles and writes it to the board.
- **Monitor** shows what the board prints.

Or in the PlatformIO terminal (the `>_` icon in the bottom bar):

```powershell
pio run -e simulator -t upload
```

```powershell
pio device monitor
```

If it stops at `Connecting......`, hold the **BOOT** button on the board until writing starts. Close the
monitor (`Ctrl + C`) before uploading if the port is busy.

## D5. The Serial Monitor is your best tool

Speed 115200. Click into it and type one letter:

| Key | What it does                                                     |
| --- | ---------------------------------------------------------------- |
| `h` | Help                                                             |
| `i` | Are both sensors found?                                          |
| `a` | Show thigh, shank and knee angle, 5 times a second (again = off) |
| `c` | Calibrate: stand still for 3 s                                   |
| `v` | Test the motor                                                   |
| `b` | Test the buzzer                                                  |
| `s` | Summary: angle, zero, strides, cues, error                       |
| `l` | Log as CSV, 50 lines a second, for Excel or Python               |

## D6. What was already tested

Tested on a PC, before any hardware:

| Test                                                       | Result                                        |
| ---------------------------------------------------------- | --------------------------------------------- |
| Both builds compile for the ESP32 DevKit V1                | Yes, 89 % of the program memory used          |
| Protocol test packets, commands and status                 | 31 of 31                                      |
| Gait events: brace code against app code, same input       | Identical in 16 of 16 recordings              |
| Packets from the brace code, read by the app's own decoder | 5774 of 5774                                  |
| The app's three calibration checks                         | Passed; standing knee 0.1°, bend 90.1°        |
| Simulated normal walking: false cues                       | 0                                             |
| Simulated faults: cues of the brace and alerts of the app  | 22 of 22 stiff, 23 of 23 hyperextension agree |
| All 24 ways a sensor board can be turned                   | Correct angle and direction in each           |
| Loose sensor wire, sleeping sensor, moving at power-on     | Detected, and recovers                        |

These use **simulated** leg motion. They show that the logic is right and that brace and app fit together.
They do **not** show how accurate your real brace is.

---

# Part E: Link the hardware, step by step

Do not skip steps, and do not go on until the ✅ line is true. If it is not, see Part F.

## Step 1: ESP32 alone, connected to the app

_Needs: the ESP32 and a USB cable. Nothing else connected._

1. Upload the **`simulator`** build and open the monitor. You should see something like:

   ```text
   KNEECARE brace, firmware 1.0.0-sim
   Simulator: no sensors needed
   Bluetooth name: SKO-Brace-1A2B
   ```

   The blue LED blinks: it is waiting for the app.

2. Open the live app in Chrome or Edge with Bluetooth switched on. **Do not pair the brace in the Windows
   Bluetooth settings.**
3. Home → **Connect brace** → choose `SKO-Brace-…` → **Pair**. The LED stays on.
4. Open **Device**. Check firmware `1.0.0-sim`, packet rate about **50 Hz**, bad packets 0.
5. **Calibrate:** run all three steps. The simulated leg stands still by itself in step 2.
6. **Live Session → Start.** Every 5th stride is stiff and every 7th goes backwards, so alerts appear.
7. Press the **EN** button on the ESP32. The app shows that the link is lost and should reconnect by itself.
   The restart also clears the zero, so calibrate again.
8. **Stop.** The report opens.

✅ _The app is linked with a real ESP32 over real Bluetooth. This is already worth showing at a review._

## Step 2: Both sensors found

1. Unplug USB. Connect both MPU6050 boards on a breadboard (table in C2).
2. Upload the **`brace`** build, open the monitor, type `i`:

   ```text
   Thigh 0x68: found (id 0x68)
   Shank 0x69: found (id 0x69)
   ```

   The `id` is normally 0x68 for **both**. Values such as 0x70 or 0x98 are compatible copies and are fine too.

✅ _Both say `found`. Pull one wire: `s` shows an error. Put it back: the error goes away within about a second._

## Step 3: Correct directions

Fix the boards to the uprights (or hold them exactly that way), set the mounting in `config.h` (C4), upload again
and type `a`. Compare with this table. A few degrees off are fine.

| Position                                   | thigh     | shank         |
| ------------------------------------------ | --------- | ------------- |
| Standing straight                          | about 0   | about 0       |
| Sitting, lower leg hanging straight down   | about +90 | about 0       |
| Sitting, leg stretched out forward         | about +90 | about +90     |
| Standing, heel lifted backward (knee bent) | about 0   | negative      |
| _Moving_ the lower leg forward             | –         | gyro positive |

- Forward gives **minus**: `FORWARD` has the wrong sign (`POS` ↔ `NEG`) for that sensor.
- Standing gives about **180**: `UP` has the wrong sign.
- Standing gives about **90**: X and Y are swapped.
- The **thigh** number moves when you move the shank: the two AD0 wires are swapped.

✅ _All rows match. Without this step nothing after it can work._

## Step 4: Calibration on the bench

Hold both sensors as on a straight leg, keep still and type `c`. After 3 s it prints
`Calibrated: standing zero …`, and with `a` the knee reads about 0. Now bend to 90° beside a set square or goniometer.

✅ _Straight reads 0° ± 3°, a right angle reads 90° ± 5°._

## Step 5: Motor and buzzer

Add the motor circuit and buzzer. Type `v`, then `b`.

✅ _A clear buzz and a clear tone, and the ESP32 does not restart._

## Step 6: The brace in the app, on the bench

1. Connect in the app as in step 1. **Device** shows firmware `1.0.0`.
2. **Raw live values:** bend the brace by hand. Knee, thigh and shank follow. Both IMU error flags are off.
3. **Test cue → Vibration** and **Audio** work from the app.
4. Watch **Dropped packets** for two minutes. 50 Hz × 120 s = 6000 packets, so 2 % is 120.

✅ _About 50 Hz, fewer than 2 % dropped, cues work from the app._

## Step 7: Battery and closed pods

1. Set the MT3608 to 5.0 V (C3), switch the battery off, unplug USB, connect everything, switch on.
2. If you built the battery measurement: set `BATTERY_FITTED` to 1 and upload over USB with the battery switched
   **off**. Then compare the battery voltage on a multimeter with the app: full (4.2 V) is 100 %, 3.8 V about 50 %.
   Correct `BATTERY_DIVIDER` if needed.
3. Close the pods. Fix the cable with a slack loop.

✅ _Runs from the battery for 15 minutes with the app connected, and nothing gets hot._

## Step 8: On the leg

1. **Patients:** add `P-001` with the correct side. Swing target 40°, limit 0°, cue vibration.
2. Put the brace on. The hinge sits at the height of the knee joint, the straps are tight.
3. Switch on and stand still for two seconds (the gyros find their zero).
4. **Calibrate:** swing the leg; stand straight and still; bend slowly past 60°.
5. **Live Session → Start.** Walk 20 steps in a straight line at normal speed.

✅ _Each step gives one peak of roughly 50 to 70° on the chart, strides count up, almost no alerts._

Calibrate again after every power-on, every time the brace is put on, and when it slips.

## Step 9: The two faults

1. Walk with a deliberately stiff knee: **one long** pulse and the alert "Stiff knee".
2. Standing on the leg while walking, _gently_ push the knee back as far as is comfortable. If your brace has the
   0° stop block, the knee cannot go past 0°. Then set the patient's hyperextension limit to **+5°** for this test and explain why.
   **Never force the knee.**
3. Walk normally again: the pulses stop.
4. **Stop**, check the report, then save the PDF.

✅ _Hardware and software are linked. Continue with Part G if the cues are not right, otherwise with Part H._

---

# Part F: When something does not work

## F1. Uploading and the board

| What you see                      | Likely cause and fix                                                                                                                                   |
| --------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------ |
| No COM port                       | Charge-only cable, or driver missing (D1). Try another cable first                                                                                     |
| `Connecting......` then a timeout | Hold **BOOT** while uploading. If uploads break off: `upload_speed = 115200`                                                                           |
| `Access is denied` / port busy    | A Serial Monitor is still open. Close it                                                                                                               |
| Strange characters in the monitor | Speed is not 115200                                                                                                                                    |
| `Brownout detector was triggered` | Weak power: other USB port or cable, 100 µF capacitor at 3V3, check the motor circuit                                                                  |
| Restarts when the motor runs      | Diode or capacitor missing, or motor connected directly to a pin                                                                                       |
| Build fails after an edit         | Read the **first** red line. To go back: `git checkout -- firmware/brace` (this deletes your edits there, and works only once the folder is committed) |

## F2. Sensors

| What you see                       | Likely cause and fix                                                           |
| ---------------------------------- | ------------------------------------------------------------------------------ |
| Both `NOT FOUND`                   | SDA and SCL swapped, no 3V3 or GND, pins not soldered                          |
| Only the shank `NOT FOUND`         | Its AD0 is not on 3V3                                                          |
| Errors come and go                 | Loose wire or long cable: solder, twist SDA with GND, set `I2C_HZ` to `100000` |
| `err` stays 4                      | The brace never kept still for one second after power-on                       |
| Angle drifts while standing still  | Restart while still, or lower `FILTER_ALPHA` to 0.98                           |
| Knee is wrong by a constant amount | Calibrate again, standing really straight                                      |
| Knee gets **smaller** when bending | Mounting setting is wrong: Step 3                                              |

## F3. Bluetooth and the app

| What you see                               | Likely cause and fix                                                                                                  |
| ------------------------------------------ | --------------------------------------------------------------------------------------------------------------------- |
| No **Connect brace** button                | Browser without Web Bluetooth. Use Chrome or Edge, not an iPhone                                                      |
| Works on `localhost`, not on `http://192…` | Web Bluetooth needs `https://` or `localhost`. Use the live link                                                      |
| The list is empty                          | LED does not blink: no power, or another tab or phone is connected. Bluetooth off? On Android also switch on Location |
| Found, but connecting fails                | Remove the brace from the Windows Bluetooth settings, restart the ESP32, reload the page                              |
| Connected, but no data                     | Look at the monitor: `Command 0x01` must appear. Disconnect and connect again                                         |
| Many dropped packets                       | Go closer, body not in between, keep metal away from the ESP32's antenna end, keep the tab in front                   |
| Link drops while walking                   | Battery contact or power: check the MT3608 output while the motor runs                                                |
| Device page shows bad packets              | `protocol.h` was changed. Restore it                                                                                  |
| The live chart stutters                    | Laptop on battery: plug it in                                                                                         |

## F4. Walking

| What you see                           | Likely cause and fix                                                       |
| -------------------------------------- | -------------------------------------------------------------------------- |
| Angle is fine, but strides stay 0      | Shank gyro has the wrong sign (Step 3), or very slow walking (Part G)      |
| Too many strides                       | Loose shank sensor. Fix it firmly before changing any number               |
| Hyperextension alert at every step     | Zero taken with a bent knee: calibrate again. Or set the limit to −3°      |
| Stiff-knee alert during normal walking | Brace slipped or target too high. Compare with the peak in the report      |
| Alert in the app, but no vibration     | Not calibrated since power-on, cues switched off, or cue type set to audio |
| Calibration step 2 always starts again | The person moves (more than 30 °/s). Hold on to a chair                    |
| Bend check fails with a jump           | A strap slips or a wire is loose                                           |

**Which side has the problem?** Try **demo mode**: if that works, the app is fine. Then upload the
**`simulator`** build: if that works too, Bluetooth is fine, and the problem is in wiring, mounting or settings.

---

# Part G: Tuning on the real leg

Fix wiring, straps and mounting **first**. Then change **one** number at a time, and write down before and after.

| Problem                           | Where                          | Change                                                      |
| --------------------------------- | ------------------------------ | ----------------------------------------------------------- |
| Cue comes too often or too rarely | App → Patients                 | Target and limit. **No code needed: always try this first** |
| Vibration too weak                | App → patient's intensity      | 1 to 3; the strengths are `MOTOR_DUTY` in `config.h`        |
| Angle disturbed by every step     | `config.h` → `FILTER_ALPHA`    | 0.99 → 0.995                                                |
| Angle drifts slowly               | `config.h` → `FILTER_ALPHA`    | 0.99 → 0.98                                                 |
| Very slow walking: strides missed | `gait.h` → `MIN_PEAK_DPS`      | 100 → 70, **and in the app too, see below**                 |
| Extra strides from shaking        | `gait.h` → `HS_HYSTERESIS_DPS` | 20 → 35, **and in the app too, see below**                  |

**About `FILTER_ALPHA`.** The plan says 0.98. This firmware uses **0.99**, because in the simulated walking test the
knee error was smaller:

| `FILTER_ALPHA` | Knee error (RMSE), simulated walking  |
| -------------- | ------------------------------------- |
| 0.98 (plan)    | 4.8°                                  |
| **0.99**       | **2.5°**                              |
| 0.995          | 1.6°, but drifts more on real sensors |

The simulation is simplified, so let your own Part H measurement decide. If you keep 0.99, write it in the report.

**Numbers in `gait.h` exist twice.** The app runs the same detection in `src/core/analysis/gaitEvents.ts`
(`minPeakDps`, `heelStrikeHysteresisDps`). If you change only one side, the brace and the report count different strides.
Changing the app means running its tests again (Part I).

---

# Part H: Validation and the final review

## H1. Accuracy test

**Still angles with a goniometer** (the Validate screen has a table for them). Hold the leg at about 0, 15, 30, 45, 60, 75 and 90°. Read the goniometer first, then the
app. Repeat three times.

**Walking with Kinovea:**

1. Phone on a tripod, exactly from the side, at knee height, 3 to 4 m away, 60 frames per second or more.
2. Coloured stickers on hip, knee and ankle.
3. Start a session in the app, then the video. Walk 8 to 10 steps past the camera.
4. In Kinovea, track the knee angle and export time and angle as CSV.
5. App → **Validate** → choose the session → **Import CSV**. The app lines both curves up in time.
6. Note MAE, RMSE, largest error, n and R². Repeat with at least three people and three walks each.

**Counting events:** count steps, stiff knees and vibrations in the video and compare them with the report.

**Cue delay:** film knee and motor in slow motion (240 fps). Count the frames from fault to vibration. 48 frames are 200 ms.

## H2. Targets from your first review

| Target                                | Measured | Pass? |
| ------------------------------------- | -------- | ----- |
| Knee angle error (RMSE) below 8°      |          |       |
| At least 90 % of gait events correct  |          |       |
| Fault to vibration below 200 ms       |          |       |
| About 50 packets/s, below 2 % dropped |          |       |
| Standing after calibration: 0° ± 3°   |          |       |
| Cost about ₹2,000                     |          |       |

Write down what you really measure, even if a target is missed. An honest number with a reason is worth more in a
viva than a perfect one without data.

## H3. Demo in three minutes

1. **Home:** "No installation. I open a link and connect the brace."
2. **Patient** `P-001` with targets.
3. **Calibrate:** sensors, stand still, bend.
4. **Live:** normal walking, then stiff knee → vibration and alert.
5. **Stop → Report → PDF.**
6. **Validate:** your measured numbers.

**The evening before:** charge the brace and the laptop, open the live link once so that it works offline, export a backup,
and do the whole demo once.

**Plan B, in this order:** saved session and its report → ESP32 with the `simulator` build → demo mode. Always say
openly when data is simulated.

## H4. Likely viva questions

| Question                                 | Short answer                                                                              |
| ---------------------------------------- | ----------------------------------------------------------------------------------------- |
| Why two sensors?                         | The knee angle is the difference between thigh and shank                                  |
| Why not only the accelerometer?          | Walking shakes it. Only the gyroscope is fast enough, but it drifts, so both are combined |
| Why Bluetooth Low Energy?                | Low power, built into the ESP32, and the browser can use it without an installed app      |
| Why 50 packets a second?                 | Knee motion in walking is slow compared with that, and 20 bytes fit into one packet       |
| Why does the brace decide about the cue? | No delay from the radio, and it works without the app                                     |
| How do you notice lost data?             | Every packet has a number; a gap is counted                                               |
| Where is the data?                       | Only in the browser on that device. Patients are codes, not names                         |
| What are the limits?                     | One leg, healthy volunteers, movement in one plane, depends on a firm fit                 |

---

# Part I: Working without Claude

Your project does not depend on Claude. The app stays online, and all code is on your laptop and on GitHub.

## I1. Save and publish

This guide and `firmware/brace` are new. If they are not on GitHub yet, or whenever you changed something:

```powershell
cd "D:\6th Sem PBL\AT PBL Software"
```

```powershell
git status
```

```powershell
git add firmware docs
```

```powershell
git commit -m "feat: brace firmware and hardware guide"
```

```powershell
git push
```

You work on the branch `feat/app-screens-live-ble`. The live app is published from `main`. To bring your work there:

```powershell
git checkout main
```

```powershell
git merge feat/app-screens-live-ble
```

```powershell
git push
```

```powershell
git checkout feat/app-screens-live-ble
```

**Before you publish a change to the app**, run these and publish only if all pass:

```powershell
npm run lint; npm run typecheck; npm run format:check; npm test
```

GitHub then tests again and updates the live app within a few minutes: **Actions** tab, green tick. If the new version does not
appear, reload the page or press the update button in the app.

**If you broke something:** `git log --oneline` lists the saved states. The tag `v1.0.0` is the finished, working app.

## I2. Getting help from another AI or a friend

Give them this text, together with the file it is about:

```text
Project KNEECARE: a smart knee brace. An ESP32 DevKit V1 with two MPU6050 sends 20-byte packets over BLE
to a finished React web app (Web Bluetooth). Firmware: firmware/brace, VS Code + PlatformIO, Arduino
framework, espressif32@6.12.0. The BLE contract in docs/PROTOCOL.md is frozen: do not change protocol.h,
the UUIDs or the packet. The app is finished: do not change it. Settings are in include/config.h.
I am at step __ of Part E in docs/KNEECARE_COMPLETE_GUIDE.md.
What I did: __
What I expected: __
What happened (full Serial Monitor text): __
```

Good places to look: [PlatformIO docs](https://docs.platformio.org), [Espressif Arduino docs](https://docs.espressif.com/projects/arduino-esp32/),
[Random Nerd Tutorials](https://randomnerdtutorials.com) (ESP32 with MPU6050). For Bluetooth, the free phone app **nRF Connect** shows
whether the brace advertises.

## I3. The other documents

- [SOFTWARE_PLAN.md](SOFTWARE_PLAN.md): the full specification
- [PROTOCOL.md](PROTOCOL.md): the Bluetooth contract, and [protocol-vectors.json](protocol-vectors.json) with test packets
- [README](../README.md): short overview with screenshots

---

# Appendix: the complete ESP32 code

These are the files in `firmware/brace`. You do **not** need to type them: open that folder in VS Code. If you ever have to
rebuild it, create a folder with this structure (D2) and copy each block into its file.

## `platformio.ini`

Board and builds.

```ini
; KNEECARE brace firmware: ESP32 DevKit V1, VS Code + PlatformIO.
;   simulator = bare ESP32, no sensors: made-up walking, everything else is the real code
;   brace     = the real brace with two MPU6050 sensors

[platformio]
default_envs = brace

[env]
platform = espressif32@6.12.0
board = esp32doit-devkit-v1
framework = arduino
monitor_speed = 115200
monitor_filters = esp32_exception_decoder
build_flags = -Wall
; If the port is not found by itself, set it here (Device Manager shows the number):
; upload_port = COM5
; monitor_port = COM5
; If uploads fail half-way, use a slower speed:
; upload_speed = 115200

[env:brace]

[env:simulator]
build_flags = ${env.build_flags} -DSIMULATOR=1
```

## `include/config.h`

**Your settings.** Normally the only file you change.

```cpp
// Everything you may need to change for your own brace is in this file.
#pragma once
#include <stdint.h>

#ifndef SIMULATOR
#define SIMULATOR 0
#endif

#if SIMULATOR
#define FW_VERSION "1.0.0-sim"
#else
#define FW_VERSION "1.0.0"
#endif

// ── Pins (ESP32 DevKit V1) ──────────────────────────────────────────────────────────
#define PIN_SDA 21
#define PIN_SCL 22
#define PIN_MOTOR 25     // through 1 kOhm to the base of the NPN transistor
#define PIN_BUZZER 26
#define PIN_LED 2        // blue LED on the board
#define PIN_BATTERY 35   // middle of the 100k / 100k divider
#define PIN_FSR_HEEL 34
#define PIN_FSR_FORE 32

// ── What is fitted: leave at 0 until the part is really wired ───────────────────────
#define BATTERY_FITTED 0  // 0 = the app always shows 100 %
#define FSR_FITTED 0      // 1 = both foot sensors wired
#define BUZZER_ACTIVE 0   // 0 = passive piezo (needs a tone), 1 = beeps on plain DC

// ── Sensors ─────────────────────────────────────────────────────────────────────────
#define THIGH_IMU_ADDR 0x68  // AD0 to GND
#define SHANK_IMU_ADDR 0x69  // AD0 to 3V3
#define I2C_HZ 400000        // use 100000 if a long cable gives sensor errors

// How each MPU6050 sits on the leg. Look at the X and Y arrows printed on the board:
//   FORWARD = the arrow that points the way the patient walks
//   UP      = the arrow that points up the leg, towards the hip
// Put a minus version (AXIS_NEG_...) when the arrow points the opposite way. The gyro
// direction is worked out from these two, so there is no separate sign to get wrong.
enum Axis : uint8_t { AXIS_POS_X, AXIS_NEG_X, AXIS_POS_Y, AXIS_NEG_Y, AXIS_POS_Z, AXIS_NEG_Z };
static const Axis THIGH_FORWARD = AXIS_POS_X;
static const Axis THIGH_UP = AXIS_POS_Y;
static const Axis SHANK_FORWARD = AXIS_POS_X;
static const Axis SHANK_UP = AXIS_POS_Y;

// ── Angle filter ────────────────────────────────────────────────────────────────────
static const uint32_t SAMPLE_HZ = 100;     // sensor reading and gait logic
// Share of the gyro in the angle. The plan says 0.98; 0.99 trusts the accelerometer less, and
// that one is disturbed by every step. Lower it if the angle drifts while standing still.
static const float FILTER_ALPHA = 0.99f;

// ── Cues ────────────────────────────────────────────────────────────────────────────
static const uint8_t MOTOR_DUTY[4] = {0, 150, 200, 255};  // intensity 1, 2, 3 (of 255)
static const uint32_t BUZZER_HZ = 2700;

// ── Battery (one LiPo cell, resting voltage) ────────────────────────────────────────
static const float BATTERY_DIVIDER = 2.0f;  // 100k / 100k. Correct it with a multimeter.
```

## `src/main.cpp`

Tasks, Bluetooth, motor, buzzer, battery, serial commands.

```cpp
// KNEECARE smart knee brace: ESP32 DevKit V1 + two MPU6050 + vibration motor + buzzer.
//
//   sensor task (100 times a second): read IMUs -> BraceCore -> cues -> packet queue
//   loop():                           Bluetooth, status once a second, serial commands
//
// Bluetooth follows docs/PROTOCOL.md (v2.0) exactly. Settings are in include/config.h.
// Serial Monitor: 115200 baud, type h for help.

#include <Arduino.h>
#include <BLE2902.h>
#include <BLEDevice.h>
#include <BLEServer.h>
#include <BLEUtils.h>
#include <Wire.h>

#include "brace_core.h"
#include "mpu6050.h"
#include "sim_imu.h"

struct Packet {
  uint8_t bytes[SKO_PACKET_LENGTH];
};

static BraceCore g_core;  // changed only by the sensor task
static QueueHandle_t g_commands, g_packets;
static BLECharacteristic *g_data, *g_status;
static volatile bool g_connected = false, g_streaming = false, g_advertise = false;
static volatile uint8_t g_rateHz = 50, g_battery = 100;
static volatile uint32_t g_stiffCues = 0, g_hyperCues = 0, g_calibrations = 0, g_lateSamples = 0;

// ── Cues: motor and buzzer, without ever blocking ───────────────────────────────────

static const uint8_t MOTOR_CH = 0, BUZZER_CH = 2;  // PWM channels with separate timers

static void motor(uint8_t duty) { ledcWrite(MOTOR_CH, duty); }
static void buzzer(bool on) {
#if BUZZER_ACTIVE
  digitalWrite(PIN_BUZZER, on);
#else
  ledcWrite(BUZZER_CH, on ? 128 : 0);
#endif
}

/** Plays `pulses` pulses of onMs with 80 ms gaps. */
class CuePlayer {
 public:
  void play(bool vibrate, bool sound, uint8_t duty, int pulses, uint32_t onMs) {
    vibrate_ = vibrate;
    sound_ = sound;
    duty_ = duty;
    left_ = pulses;
    onMs_ = onMs;
    on_ = false;
    next_ = millis();
  }
  void update() {
    if ((!left_ && !on_) || (int32_t)(millis() - next_) < 0) return;
    on_ = !on_;
    if (on_) left_--;
    next_ = millis() + (on_ ? onMs_ : 80);
    motor(on_ && vibrate_ ? duty_ : 0);
    buzzer(on_ && sound_);
  }

 private:
  bool vibrate_ = false, sound_ = false, on_ = false;
  uint8_t duty_ = 0;
  int left_ = 0;
  uint32_t onMs_ = 0, next_ = 0;
};
static CuePlayer g_cue;

static void playCue(int pulses, uint32_t onMs) {
  const uint8_t mode = g_core.cueMode();  // 1 vibration, 2 audio, 3 both
  g_cue.play(mode & 1, mode & 2, MOTOR_DUTY[g_core.intensity()], pulses, onMs);
}

// ── Sensor task ─────────────────────────────────────────────────────────────────────

#if SIMULATOR
static SimulatedLeg g_leg;
#else
static Mpu6050 g_thighImu(THIGH_IMU_ADDR), g_shankImu(SHANK_IMU_ADDR);
#endif

static uint8_t readFsr(int pin) {
#if FSR_FITTED
  return (uint8_t)min(255L, (long)analogReadMilliVolts(pin) * 255L / 3100L);
#else
  (void)pin;
  return 0;
#endif
}

static void handleCommand(const SkoCommand& c) {
  switch (c.opcode) {
    case SKO_OP_SET_TARGETS: g_core.setTargets(c); break;
    case SKO_OP_CALIBRATE_STANDING:
      g_core.startCalibration(millis());
#if SIMULATOR
      g_leg.stand(4.5f);
#endif
      break;
    case SKO_OP_TEST_CUE:  // works even when cues are off
      g_cue.play(c.value == 1, c.value == 2, MOTOR_DUTY[g_core.intensity()], 1, 300);
      break;
    case SKO_OP_SET_RATE: g_rateHz = c.value; break;
    case SKO_OP_START_STREAM: g_streaming = true; break;
    case SKO_OP_STOP_STREAM: g_streaming = false; break;
  }
}

static void sensorTask(void*) {
  TickType_t wake = xTaskGetTickCount();
  uint32_t lastUs = micros();
#if !SIMULATOR
  uint32_t retryAt = 0;
#endif
  uint8_t sinceSent = 0;
  for (;;) {
    vTaskDelayUntil(&wake, pdMS_TO_TICKS(1000 / SAMPLE_HZ));
    const uint32_t nowUs = micros();
    float dt = (nowUs - lastUs) * 1e-6f;
    lastUs = nowUs;
    if (dt > 0.015f) g_lateSamples++;
    dt = constrain(dt, 0.001f, 0.05f);

    SkoCommand c;
    while (xQueueReceive(g_commands, &c, 0) == pdTRUE) handleCommand(c);

    ImuSample thigh, shank;
#if SIMULATOR
    g_leg.next(dt, thigh, shank);
#else
    thigh = g_thighImu.read();
    shank = g_shankImu.read();
    const bool fault = g_core.thigh().error() || g_core.shank().error();
    if (fault && (int32_t)(millis() - retryAt) >= 0) {
      retryAt = millis() + 1000;  // loose wire: wake the sensor up again
      if (g_core.thigh().error()) g_thighImu.begin();
      if (g_core.shank().error()) g_shankImu.begin();
    }
#endif
    const BraceOutput o =
        g_core.step(millis(), dt, thigh, shank, readFsr(PIN_FSR_HEEL), readFsr(PIN_FSR_FORE));
    if (o.hyperextensionCue) {
      playCue(2, 120);  // two short pulses: knee went backwards
      g_hyperCues++;
    } else if (o.stiffKneeCue) {
      playCue(1, 250);  // one long pulse: bend the knee more
      g_stiffCues++;
    }
    if (o.calibrationDone) g_calibrations++;
    g_cue.update();

    if (++sinceSent >= SAMPLE_HZ / g_rateHz) {
      sinceSent = 0;
      if (g_connected && g_streaming) {
        Packet p;
        g_core.packet(g_battery, p.bytes);
        xQueueSend(g_packets, &p, 0);  // full queue = a dropped packet; the app counts it
      }
    }
  }
}

// ── Bluetooth ───────────────────────────────────────────────────────────────────────

static void queueCommand(const uint8_t* bytes, size_t len) {
  SkoCommand c;
  const SkoCmdError err = sko_decode_command(bytes, len, &c);
  if (err != SKO_CMD_OK) {
    Serial.printf("Command rejected (%s)\n", sko_cmd_error_name(err));
    return;
  }
  Serial.printf("Command 0x%02X\n", c.opcode);
  xQueueSend(g_commands, &c, pdMS_TO_TICKS(20));
}

class ServerCallbacks : public BLEServerCallbacks {
  void onConnect(BLEServer* server, esp_ble_gatts_cb_param_t* param) override {
    // Ask for a 15-30 ms connection interval so 50-100 packets a second fit easily.
    server->updateConnParams(param->connect.remote_bda, 12, 24, 0, 400);
    g_connected = true;
    Serial.println("App connected");
  }
  void onDisconnect(BLEServer*) override {
    g_connected = false;
    g_streaming = false;
    g_advertise = true;
    Serial.println("App disconnected");
  }
};

class ControlCallbacks : public BLECharacteristicCallbacks {
  void onWrite(BLECharacteristic* c) override {
    const auto v = c->getValue();
    queueCommand((const uint8_t*)v.c_str(), v.length());
  }
};

static void startBluetooth() {
  char name[20];
  const uint64_t mac = ESP.getEfuseMac();
  snprintf(name, sizeof name, SKO_NAME_PREFIX "%02X%02X", (unsigned)((mac >> 32) & 0xff),
           (unsigned)((mac >> 40) & 0xff));
  BLEDevice::init(name);
  BLEServer* server = BLEDevice::createServer();
  server->setCallbacks(new ServerCallbacks());
  BLEService* service = server->createService(SKO_SERVICE_UUID);
  g_data = service->createCharacteristic(SKO_DATA_UUID, BLECharacteristic::PROPERTY_NOTIFY);
  g_data->addDescriptor(new BLE2902());
  service
      ->createCharacteristic(SKO_CONTROL_UUID, BLECharacteristic::PROPERTY_WRITE |
                                                   BLECharacteristic::PROPERTY_WRITE_NR)
      ->setCallbacks(new ControlCallbacks());
  g_status = service->createCharacteristic(
      SKO_STATUS_UUID, BLECharacteristic::PROPERTY_READ | BLECharacteristic::PROPERTY_NOTIFY);
  g_status->addDescriptor(new BLE2902());
  service->start();
  BLEAdvertising* adv = BLEDevice::getAdvertising();
  adv->addServiceUUID(SKO_SERVICE_UUID);
  adv->setScanResponse(true);  // the name goes into the scan response
  BLEDevice::startAdvertising();
  Serial.printf("Bluetooth name: %s\n", name);
}

static void publishStatus() {
  char json[SKO_STATUS_MAX + 1];
  const size_t n = sko_encode_status(json, sizeof json, FW_VERSION, g_battery,
                                     g_core.calibrated(), g_rateHz, g_core.errorCode());
  g_status->setValue((uint8_t*)json, n);
  if (g_connected) g_status->notify();
}

// ── Battery ─────────────────────────────────────────────────────────────────────────

static void readBattery() {
#if BATTERY_FITTED
  static float volts = 0;
  uint32_t mv = 0;
  for (int i = 0; i < 16; i++) mv += analogReadMilliVolts(PIN_BATTERY);
  const float v = mv / 16.0f / 1000.0f * BATTERY_DIVIDER;
  volts = volts == 0 ? v : volts + 0.2f * (v - volts);
  static const float table[][2] = {{3.30f, 0},  {3.60f, 10}, {3.70f, 30}, {3.80f, 50},
                                   {3.90f, 65}, {4.00f, 80}, {4.10f, 92}, {4.20f, 100}};
  float pct = volts <= table[0][0] ? 0 : 100;
  for (int i = 1; i < 8; i++) {
    if (volts > table[i - 1][0] && volts <= table[i][0]) {
      pct = table[i - 1][1] + (volts - table[i - 1][0]) / (table[i][0] - table[i - 1][0]) *
                                  (table[i][1] - table[i - 1][1]);
    }
  }
  g_battery = (uint8_t)lroundf(pct);
#endif
}

// ── Serial Monitor commands ─────────────────────────────────────────────────────────

static char g_view = 0;  // a = angles, l = CSV log

static void printHelp() {
  Serial.println(
      "h help | i find sensors | a show angles | l CSV log | c calibrate (stand still 3 s)\n"
      "v test motor | b test buzzer | s summary");
}

static void findSensors() {
#if SIMULATOR
  Serial.println("Simulator: no sensors needed");
#else
  const int t = g_thighImu.whoAmI(), s = g_shankImu.whoAmI();
  Serial.printf("Thigh 0x%02X: %s (id 0x%02X)\n", THIGH_IMU_ADDR, t < 0 ? "NOT FOUND" : "found",
                t & 0xff);
  Serial.printf("Shank 0x%02X: %s (id 0x%02X)\n", SHANK_IMU_ADDR, s < 0 ? "NOT FOUND" : "found",
                s & 0xff);
#endif
}

static void serialCommands() {
  if (!Serial.available()) return;
  const char c = Serial.read();
  const uint8_t calibrate[] = {SKO_OP_CALIBRATE_STANDING};
  const uint8_t vibrate[] = {SKO_OP_TEST_CUE, 1}, beep[] = {SKO_OP_TEST_CUE, 2};
  switch (c) {
    case 'h': printHelp(); break;
    case 'i': findSensors(); break;
    case 'c': queueCommand(calibrate, 1); break;
    case 'v': queueCommand(vibrate, 2); break;
    case 'b': queueCommand(beep, 2); break;
    case 'a':
    case 'l':
      g_view = g_view == c ? 0 : c;
      if (g_view == 'l') Serial.println("t_ms,knee_deg,thigh_deg,shank_deg,gyro_dps,phase");
      break;
    case 's':
      Serial.printf("knee %.1f, zero %.1f, calibrated %d, strides %lu, last swing peak %.0f, "
                    "stiff cues %lu, hyperextension cues %lu, error %u, late samples %lu\n",
                    g_core.knee(), g_core.zero(), g_core.calibrated(),
                    (unsigned long)g_core.strides(), g_core.lastPeak(),
                    (unsigned long)g_stiffCues, (unsigned long)g_hyperCues, g_core.errorCode(),
                    (unsigned long)g_lateSamples);
      break;
  }
}

static void serialView(uint32_t now) {
  static uint32_t next = 0;
  if (!g_view || (int32_t)(now - next) < 0) return;
  next = now + (g_view == 'l' ? 20 : 200);
  if (g_view == 'l') {
    Serial.printf("%lu,%.2f,%.2f,%.2f,%.1f,%u\n", (unsigned long)now, g_core.knee(),
                  g_core.thigh().angle(), g_core.shank().angle(), g_core.shank().gyro(),
                  g_core.phase());
  } else {
    Serial.printf("thigh %6.1f  shank %6.1f  knee %6.1f  shank gyro %6.1f  %s\n",
                  g_core.thigh().angle(), g_core.shank().angle(), g_core.knee(),
                  g_core.shank().gyro(), g_core.errorCode() ? "SENSOR ERROR or not still yet" : "");
  }
}

// ── Start and main loop ─────────────────────────────────────────────────────────────

void setup() {
  // Motor and buzzer off first, before anything else can take time.
  ledcSetup(MOTOR_CH, 5000, 8);
  ledcAttachPin(PIN_MOTOR, MOTOR_CH);
  motor(0);
#if BUZZER_ACTIVE
  pinMode(PIN_BUZZER, OUTPUT);
#else
  ledcSetup(BUZZER_CH, BUZZER_HZ, 8);
  ledcAttachPin(PIN_BUZZER, BUZZER_CH);
#endif
  buzzer(false);
  pinMode(PIN_LED, OUTPUT);

  Serial.begin(115200);
  delay(300);
  Serial.printf("\nKNEECARE brace, firmware %s\n", FW_VERSION);
#if !SIMULATOR
  Wire.begin(PIN_SDA, PIN_SCL, I2C_HZ);
  Wire.setTimeOut(10);
  delay(100);
  g_thighImu.begin();
  g_shankImu.begin();
#endif
  findSensors();
  readBattery();

  g_commands = xQueueCreate(8, sizeof(SkoCommand));
  g_packets = xQueueCreate(16, sizeof(Packet));
  startBluetooth();
  publishStatus();
  xTaskCreatePinnedToCore(sensorTask, "sensors", 8192, nullptr, 5, nullptr, 1);
  Serial.println("Keep the brace still for a moment (gyro zero).");
  printHelp();
}

void loop() {
  static uint32_t nextStatus = 0, stiff = 0, hyper = 0, cals = 0;
  const uint32_t now = millis();

  Packet p;
  while (xQueueReceive(g_packets, &p, 0) == pdTRUE) {
    if (!g_connected) continue;
    g_data->setValue(p.bytes, SKO_PACKET_LENGTH);
    g_data->notify();
  }
  if (g_advertise) {
    g_advertise = false;
    delay(200);  // let the Bluetooth stack finish closing the old link
    BLEDevice::startAdvertising();
  }
  if ((int32_t)(now - nextStatus) >= 0) {
    nextStatus = now + 1000;
    readBattery();
    publishStatus();
  }
  if (stiff != g_stiffCues) {
    stiff = g_stiffCues;
    Serial.printf("CUE stiff knee: swing peak %.0f deg\n", g_core.lastPeak());
  }
  if (hyper != g_hyperCues) {
    hyper = g_hyperCues;
    Serial.println("CUE hyperextension");
  }
  if (cals != g_calibrations) {
    cals = g_calibrations;
    Serial.printf("Calibrated: standing zero %.1f deg\n", g_core.zero());
  }
  digitalWrite(PIN_LED, g_connected || now % 1000 < 100);  // blink = waiting, on = connected
  serialCommands();
  serialView(now);
  delay(2);
}
```

## `include/brace_core.h`

From two sensor readings to angle, phase, cues and packet.

```cpp
// The brain of the brace: two IMU readings in, knee angle, gait phase, cues and the BLE
// packet out. Plain C++ with no hardware access, so it can also be tested on a PC.
#pragma once
#include "config.h"
#include "gait.h"
#include "protocol.h"

/** One MPU6050 reading in the sensor's own axes. */
struct ImuSample {
  float acc[3];   // g
  float gyro[3];  // deg/s
  bool ok;        // false = the sensor did not answer
};

/** What the brace should do after a sample. */
struct BraceOutput {
  bool stiffKneeCue;
  bool hyperextensionCue;
  bool calibrationDone;
};

struct Vec3 {
  float v[3];
};
static inline Vec3 axisVector(Axis a) {
  Vec3 r = {{0, 0, 0}};
  r.v[a / 2] = a % 2 ? -1.0f : 1.0f;
  return r;
}
static inline Vec3 cross(const Vec3& a, const Vec3& b) {
  return {{a.v[1] * b.v[2] - a.v[2] * b.v[1], a.v[2] * b.v[0] - a.v[0] * b.v[2],
           a.v[0] * b.v[1] - a.v[1] * b.v[0]}};
}
static inline float dot(const Vec3& a, const float* b) {
  return a.v[0] * b[0] + a.v[1] * b[1] + a.v[2] * b[2];
}

/** One segment (thigh or shank): sensor axes -> angle in the walking direction.
 *  Positive angle and gyro = the lower end of the segment moves forward. */
class Segment {
 public:
  Segment(Axis forward, Axis up)
      : fwd_(axisVector(forward)), up_(axisVector(up)), side_(cross(fwd_, up_)) {}

  void update(const ImuSample& s, float dtS) {
    if (!s.ok) {
      if (failures_ < 255) failures_++;
      return;  // keep the last angle
    }
    if (error()) filter_.reset();  // back after a gap: start from gravity again
    failures_ = 0;
    rawGyro_ = dot(side_, s.gyro);
    const float total =
        sqrtf(s.acc[0] * s.acc[0] + s.acc[1] * s.acc[1] + s.acc[2] * s.acc[2]);
    filter_.update(gyro(), dot(fwd_, s.acc), dot(up_, s.acc), dtS, FILTER_ALPHA);
    if (total < 0.05f) failures_ = 255;  // all zeros: the sensor lost power and is asleep
  }
  float angle() const { return filter_.angle(); }
  float gyro() const { return rawGyro_ - bias_; }
  float rawGyro() const { return rawGyro_; }
  void setBias(float dps) { bias_ = dps; }
  bool error() const { return failures_ >= 5; }

 private:
  Vec3 fwd_, up_, side_;
  ComplementaryFilter filter_;
  float rawGyro_ = 0, bias_ = 0;
  uint8_t failures_ = 255;  // error until the first good reading
};

/** Mean and range of a value over a time window. */
struct Window {
  double sum = 0;
  float lo = 1e9f, hi = -1e9f;
  uint32_t n = 0;
  void add(float x) {
    sum += x;
    if (x < lo) lo = x;
    if (x > hi) hi = x;
    n++;
  }
  float mean() const { return n ? (float)(sum / n) : 0; }
  float range() const { return n ? hi - lo : 0; }
};

class BraceCore {
 public:
  BraceCore() : thigh_(THIGH_FORWARD, THIGH_UP), shank_(SHANK_FORWARD, SHANK_UP) {}

  void setTargets(const SkoCommand& c) {
    swingMin_ = c.swing_min_cdeg / 100.0f;
    hyperLimit_ = c.hyper_limit_cdeg / 100.0f;
    cueMode_ = c.cue_mode;
    intensity_ = c.intensity;
  }

  /** Average the next 3 s as the standing zero (and as the gyro zero when held still). */
  void startCalibration(int32_t nowMs) {
    calibrating_ = true;
    calEnd_ = nowMs + 3000;
    calKnee_ = calThighGyro_ = calShankGyro_ = Window();
  }

  /** Call at SAMPLE_HZ. */
  BraceOutput step(int32_t t, float dtS, const ImuSample& thigh, const ImuSample& shank,
                   uint8_t fsrHeel, uint8_t fsrFore) {
    BraceOutput out = {false, false, false};
    t_ = t;
    fsrHeel_ = fsrHeel;
    fsrFore_ = fsrFore;
    thigh_.update(thigh, dtS);
    shank_.update(shank, dtS);
    const bool sensorsOk = !thigh_.error() && !shank_.error();
    if (!gyroZeroed_ && sensorsOk) findGyroZero();

    const float raw = wrap180(thigh_.angle() - shank_.angle());
    if (calibrating_) out.calibrationDone = calibrate(t, raw, sensorsOk);
    knee_ = wrap180(raw - zero_);

    GaitEvents events;
    detector_.push(t, shank_.gyro(), knee_, fsrHeel, FSR_FITTED != 0, events);
    const bool cues = cueMode_ != 0 && calibrated_ && sensorsOk;
    for (int i = 0; i < events.n; i++) {
      const GaitEvent& e = events.list[i];
      if (e.type == EV_TOE_OFF) {
        lastToeOffT_ = e.at.t;
        eventBits_ |= SKO_EVT_TOE_OFF;
      } else if (e.type == EV_HEEL_STRIKE) {
        eventBits_ |= SKO_EVT_HEEL_STRIKE;
        const float peak = peakSwing(e.at);
        if (peak > -999.0f) {
          lastPeak_ = peak;
          strides_++;
          if (cues && peak < swingMin_) {
            eventBits_ |= SKO_EVT_STIFF_KNEE_CUE;
            out.stiffKneeCue = true;
          }
        }
        previous_ = e.at;
        havePrevious_ = true;
      }
    }

    // Standing around is not "stance": the phase is only known while the person walks.
    const bool walking = havePrevious_ && t - previous_.t < 2000;
    phase_ = detector_.swinging() ? SKO_PHASE_SWING : walking ? SKO_PHASE_STANCE : SKO_PHASE_UNKNOWN;
    if (hyper_.push(t, knee_, hyperLimit_, phase_ == SKO_PHASE_STANCE) && cues) {
      eventBits_ |= SKO_EVT_HYPER_CUE;
      out.hyperextensionCue = true;
    }
    return out;
  }

  /** The 20-byte packet for the app. Events since the last packet are sent once. */
  void packet(uint8_t batteryPct, uint8_t out[SKO_PACKET_LENGTH]) {
    SkoPacket p;
    p.seq = seq_++;
    p.t_ms = (uint32_t)t_;
    p.knee_cdeg = sko_cdeg(knee_);
    p.thigh_cdeg = sko_cdeg(thigh_.angle());
    p.shank_cdeg = sko_cdeg(shank_.angle());
    p.shank_gyro_ddps = sko_ddps(shank_.gyro());
    p.phase = phase_;
    p.events = eventBits_;
    p.fsr_heel = fsrHeel_;
    p.fsr_fore = fsrFore_;
    p.flags = (calibrated_ ? SKO_FLAG_CALIBRATED : 0) | (FSR_FITTED ? SKO_FLAG_FSR_FITTED : 0) |
              (thigh_.error() ? SKO_FLAG_THIGH_IMU_ERROR : 0) |
              (shank_.error() ? SKO_FLAG_SHANK_IMU_ERROR : 0) |
              (cueMode_ ? SKO_FLAG_CUE_ENABLED : 0);
    p.battery_pct = batteryPct;
    sko_encode_packet(p, out);
    eventBits_ = 0;
  }

  /** Status "err": 0 fine, +1 thigh IMU, +2 shank IMU, +4 gyro zero not found yet. */
  uint16_t errorCode() const {
    return (thigh_.error() ? 1 : 0) | (shank_.error() ? 2 : 0) | (gyroZeroed_ ? 0 : 4);
  }
  bool calibrated() const { return calibrated_; }
  uint8_t cueMode() const { return cueMode_; }
  uint8_t intensity() const { return intensity_; }
  uint8_t phase() const { return phase_; }
  float knee() const { return knee_; }
  float zero() const { return zero_; }
  float lastPeak() const { return lastPeak_; }
  uint32_t strides() const { return strides_; }
  const Segment& thigh() const { return thigh_; }
  const Segment& shank() const { return shank_; }

 private:
  /** After power-on: the first still second gives the gyro zero. */
  void findGyroZero() {
    calThighGyro_.add(thigh_.rawGyro());
    calShankGyro_.add(shank_.rawGyro());
    if (calThighGyro_.n < SAMPLE_HZ) return;
    applyGyroZero();
    calThighGyro_ = calShankGyro_ = Window();
  }
  void applyGyroZero() {
    if (calThighGyro_.range() > 4 || calShankGyro_.range() > 4) return;  // moving
    thigh_.setBias(calThighGyro_.mean());
    shank_.setBias(calShankGyro_.mean());
    gyroZeroed_ = true;
  }

  bool calibrate(int32_t t, float rawKnee, bool sensorsOk) {
    if (!sensorsOk) {
      calibrating_ = false;  // never store a zero from a dead sensor
      return false;
    }
    calKnee_.add(rawKnee);
    if (gyroZeroed_) {
      calThighGyro_.add(thigh_.rawGyro());
      calShankGyro_.add(shank_.rawGyro());
    }
    if (t < calEnd_) return false;
    calibrating_ = false;
    zero_ = calKnee_.mean();
    calibrated_ = true;
    if (gyroZeroed_) {
      applyGyroZero();
      calThighGyro_ = calShankGyro_ = Window();
    }
    return true;
  }

  /** Highest knee angle in the swing that ends at this heel strike; -1000 = no full stride. */
  float peakSwing(const GaitPoint& hs) const {
    if (!havePrevious_) return -1000.0f;
    const int32_t ms = hs.t - previous_.t;
    if (ms < 500 || ms > 2500 || previous_.index < detector_.oldest()) return -1000.0f;
    const bool toeOff = lastToeOffT_ > previous_.t && lastToeOffT_ < hs.t;
    const int32_t split = toeOff ? lastToeOffT_ : previous_.t + ms * 6 / 10;
    float peak = -1000.0f;
    for (uint32_t i = previous_.index; i < hs.index; i++) {
      const HistorySample& h = detector_.at(i);
      if (h.t >= split && h.knee > peak) peak = h.knee;
    }
    return peak;
  }

  Segment thigh_, shank_;
  GaitDetector detector_;
  HyperextensionDetector hyper_;
  // Default targets until the app sends its own.
  float swingMin_ = 40, hyperLimit_ = 0;
  uint8_t cueMode_ = 1, intensity_ = 2;
  bool calibrating_ = false, calibrated_ = false, gyroZeroed_ = false;
  int32_t calEnd_ = 0;
  Window calKnee_, calThighGyro_, calShankGyro_;
  float zero_ = 0, knee_ = 0, lastPeak_ = 0;
  GaitPoint previous_ = {0, 0, 0};
  bool havePrevious_ = false;
  int32_t lastToeOffT_ = NEVER, t_ = 0;
  uint32_t strides_ = 0;
  uint16_t seq_ = 0;
  uint8_t phase_ = SKO_PHASE_UNKNOWN, eventBits_ = 0, fsrHeel_ = 0, fsrFore_ = 0;
};
```

## `include/gait.h`

Filter, gait events, hyperextension rule.

```cpp
// Gait maths: angle filter, gait events, strides and fault rules (plan Section 6).
// The same logic as src/core/analysis in the web app. Plain C++, no Arduino code.
#pragma once
#include <math.h>
#include <stdint.h>

static const int32_t NEVER = -1000000000;  // "long ago", in ms

static inline float wrap180(float deg) {
  while (deg > 180.0f) deg -= 360.0f;
  while (deg < -180.0f) deg += 360.0f;
  return deg;
}

// ── Complementary filter: angle = a*(angle + gyro*dt) + (1-a)*accAngle ──────────────
class ComplementaryFilter {
 public:
  void reset() { started_ = false; }
  float update(float gyroDps, float accFwdG, float accUpG, float dtS, float alpha) {
    const float acc = atan2f(accFwdG, accUpG) * 57.29578f;
    if (!started_) {
      started_ = true;
      return angle_ = acc;
    }
    const float predicted = angle_ + gyroDps * dtS;
    angle_ = wrap180(predicted + (1.0f - alpha) * wrap180(acc - predicted));
    return angle_;
  }
  float angle() const { return angle_; }

 private:
  float angle_ = 0;
  bool started_ = false;
};

// ── Gait events from the shank gyro ─────────────────────────────────────────────────
enum GaitEventType : uint8_t { EV_TOE_OFF, EV_MID_SWING, EV_HEEL_STRIKE };
struct GaitPoint {
  int32_t t;
  float gyro;
  uint32_t index;
};
struct GaitEvent {
  GaitEventType type;
  GaitPoint at;
};
struct GaitEvents {
  GaitEvent list[8];
  int n = 0;
  void add(GaitEventType type, const GaitPoint& at) {
    if (n < 8) list[n++] = {type, at};
  }
};

struct HistorySample {
  int32_t t;
  float gyro, knee;
  uint8_t fsr;
};

class GaitDetector {
 public:
  static constexpr float MIN_PEAK_DPS = 100;    // lowest mid-swing threshold
  static constexpr float PEAK_FRACTION = 0.5f;  // of the median of recent peaks
  static constexpr float HS_HYSTERESIS_DPS = 20;
  static const int PEAKS = 7;
  static const int32_t REFRACTORY_MS = 300;
  static const int32_t TOE_OFF_LOOKBACK_MS = 600;
  static const int32_t HS_TIMEOUT_MS = 500;
  static const int32_t FSR_BEFORE_MS = 80;
  static const int32_t FSR_AFTER_MS = 150;
  static const uint8_t FSR_LOADED = 30;
  static const uint32_t HISTORY = 1024;  // 10 s at 100 Hz

  void push(int32_t t, float gyro, float knee, uint8_t fsrHeel, bool fsrFitted, GaitEvents& out) {
    const uint32_t index = count_++;
    hist_[index % HISTORY] = {t, gyro, knee, fsrHeel};
    fsrFitted_ = fsrFitted;
    settleHeelStrike(t, out);
    step({t, gyro, index}, t, out);
    if (state_ == SEEK_PEAK) recoverMissedPeak(t, out);
  }

  /** The shank is swinging forward: from the start of the gyro peak to heel strike. */
  bool swinging() const { return state_ != SEEK_PEAK; }
  uint32_t oldest() const { return count_ > HISTORY ? count_ - HISTORY : 0; }
  const HistorySample& at(uint32_t index) const { return hist_[index % HISTORY]; }

 private:
  enum State : uint8_t { SEEK_PEAK, IN_PEAK, SEEK_NEGATIVE, TRACK_MINIMUM };

  static float median(const float* v, int n) {
    float s[PEAKS];
    for (int i = 0; i < n; i++) {
      int j = i;
      for (; j > 0 && s[j - 1] > v[i]; j--) s[j] = s[j - 1];
      s[j] = v[i];
    }
    return n % 2 ? s[n / 2] : 0.5f * (s[n / 2 - 1] + s[n / 2]);
  }
  static void remember(float* v, int& n, float x) {
    if (n == PEAKS) {
      for (int i = 1; i < PEAKS; i++) v[i - 1] = v[i];
      n--;
    }
    v[n++] = x;
  }
  float threshold() const {
    const float m = nPeaks_ ? PEAK_FRACTION * median(peaks_, nPeaks_) : 0;
    return fmaxf(m, MIN_PEAK_DPS);
  }

  void step(const GaitPoint& p, int32_t now, GaitEvents& out) {
    switch (state_) {
      case SEEK_PEAK:
        if (p.gyro > threshold()) {
          state_ = IN_PEAK;
          peak_ = p;
        } else if (p.gyro > MIN_PEAK_DPS && (!haveCandidate_ || p.gyro > candidate_.gyro)) {
          candidate_ = p;
          haveCandidate_ = true;
        }
        break;
      case IN_PEAK:
        if (p.gyro > peak_.gyro) peak_ = p;
        if (p.gyro < 0.5f * threshold()) confirmPeak(out);
        break;
      case SEEK_NEGATIVE:
        if (p.t - peak_.t > HS_TIMEOUT_MS) {
          state_ = SEEK_PEAK;
        } else if (p.gyro < 0) {
          state_ = TRACK_MINIMUM;
          minimum_ = p;
        }
        break;
      case TRACK_MINIMUM:
        if (p.gyro < minimum_.gyro) minimum_ = p;
        if (p.gyro > minimum_.gyro + HS_HYSTERESIS_DPS || p.t - peak_.t > HS_TIMEOUT_MS) {
          state_ = SEEK_PEAK;
          haveCandidate_ = false;
          lastHeelStrikeT_ = minimum_.t;
          if (fsrFitted_) {
            pending_ = true;  // wait for the foot sensor
            settleHeelStrike(now, out);
          } else {
            out.add(EV_HEEL_STRIKE, minimum_);
          }
        }
        break;
    }
  }

  void confirmPeak(GaitEvents& out) {
    if (peak_.t - lastPeakT_ < REFRACTORY_MS) {
      state_ = SEEK_PEAK;
      return;
    }
    const int32_t interval = peak_.t - lastPeakT_;
    if (interval < 4000) remember(intervals_, nIntervals_, (float)interval);
    lastPeakT_ = peak_.t;
    haveCandidate_ = false;
    remember(peaks_, nPeaks_, peak_.gyro);

    // Toe-off: the most negative gyro just before the peak.
    int32_t from = peak_.t - TOE_OFF_LOOKBACK_MS;
    if (lastHeelStrikeT_ + 50 > from) from = lastHeelStrikeT_ + 50;
    bool found = false;
    GaitPoint toeOff = {0, 0, 0};
    for (uint32_t i = oldest(); i < count_; i++) {
      const HistorySample& h = at(i);
      if (h.t >= peak_.t) break;
      if (h.t > from && h.gyro < 0 && (!found || h.gyro < toeOff.gyro)) {
        toeOff = {h.t, h.gyro, i};
        found = true;
      }
    }
    if (found) out.add(EV_TOE_OFF, toeOff);
    out.add(EV_MID_SWING, peak_);
    state_ = SEEK_NEGATIVE;
  }

  /** Swing suddenly much slower (normal -> stiff knee): accept the best smaller peak. */
  void recoverMissedPeak(int32_t now, GaitEvents& out) {
    if (!haveCandidate_ || nIntervals_ < 2) return;
    const float expected = median(intervals_, nIntervals_);
    const GaitPoint c = candidate_;
    if (now - lastPeakT_ < 1.6f * expected || now - c.t < 0.5f * expected) return;
    haveCandidate_ = false;
    peak_ = c;
    confirmPeak(out);
    if (state_ != SEEK_NEGATIVE) return;
    for (uint32_t i = c.index + 1; i < count_; i++) {
      step({at(i).t, at(i).gyro, i}, now, out);
      if (state_ == SEEK_PEAK) break;
    }
  }

  /** With a foot sensor: move heel strike to the moment the heel is loaded. */
  void settleHeelStrike(int32_t now, GaitEvents& out) {
    if (!pending_ || now < minimum_.t + FSR_AFTER_MS) return;
    pending_ = false;
    GaitPoint hs = minimum_;
    int previous = -1;
    for (uint32_t i = oldest(); i < count_; i++) {
      const HistorySample& h = at(i);
      if (h.t > minimum_.t + FSR_AFTER_MS) break;
      if (h.t >= minimum_.t - FSR_BEFORE_MS && previous >= 0 && previous < FSR_LOADED &&
          h.fsr >= FSR_LOADED) {
        hs = {h.t, h.gyro, i};
        lastHeelStrikeT_ = h.t;
        break;
      }
      previous = h.fsr;
    }
    out.add(EV_HEEL_STRIKE, hs);
  }

  HistorySample hist_[HISTORY];
  uint32_t count_ = 0;
  State state_ = SEEK_PEAK;
  GaitPoint peak_ = {0, 0, 0}, minimum_ = {0, 0, 0}, candidate_ = {0, 0, 0};
  bool haveCandidate_ = false, pending_ = false, fsrFitted_ = false;
  int32_t lastPeakT_ = NEVER, lastHeelStrikeT_ = NEVER;
  float peaks_[PEAKS], intervals_[PEAKS];
  int nPeaks_ = 0, nIntervals_ = 0;
};

// ── Hyperextension: below the limit in stance for 40 ms; re-arms 2 deg above it ─────
class HyperextensionDetector {
 public:
  bool push(int32_t t, float knee, float limit, bool inStance) {
    if (inStance && knee < limit) {
      if (!below_) {
        below_ = true;
        since_ = t;
      }
      if (armed_ && t - since_ >= 40) {
        armed_ = false;
        return true;
      }
      return false;
    }
    below_ = false;
    if (knee > limit + 2.0f) armed_ = true;
    return false;
  }

 private:
  bool below_ = false, armed_ = true;
  int32_t since_ = 0;
};
```

## `include/mpu6050.h`

Sensor driver.

```cpp
// Small MPU6050 driver over I2C (no library needed). Also accepts the MPU6500-family chips
// that are often sold on the same blue GY-521 board.
#pragma once
#include <Arduino.h>
#include <Wire.h>

#include "brace_core.h"

class Mpu6050 {
 public:
  explicit Mpu6050(uint8_t address) : addr_(address) {}

  /** Identity register: 0x68 = MPU6050, 0x70/0x71/0x98 = close relatives, -1 = no answer. */
  int whoAmI() {
    Wire.beginTransmission(addr_);
    Wire.write(0x75);
    if (Wire.endTransmission(false) != 0 || Wire.requestFrom(addr_, (uint8_t)1) != 1) return -1;
    return Wire.read();
  }

  /** Wake up and configure. Quick enough to call again when a loose wire is back. */
  bool begin() {
    bool ok = write(0x6B, 0x01);  // awake, clock from the gyro
    ok = write(0x1A, 0x04) && ok;  // low-pass about 20 Hz (the app gets 50 samples/s)
    ok = write(0x19, 0x04) && ok;  // 200 readings/s
    ok = write(0x1B, 0x10) && ok;  // gyro +-1000 deg/s
    ok = write(0x1C, 0x10) && ok;  // accelerometer +-8 g
    const int id = whoAmI();
    if (id != 0x68 && id != -1) write(0x1D, 0x04);  // MPU6500 family: accel low-pass
    return ok;
  }

  ImuSample read() {
    ImuSample s = {{0, 0, 0}, {0, 0, 0}, false};
    Wire.beginTransmission(addr_);
    Wire.write(0x3B);
    if (Wire.endTransmission(false) != 0 || Wire.requestFrom(addr_, (uint8_t)14) != 14) return s;
    int16_t raw[7];  // acc x y z, temperature, gyro x y z
    for (int i = 0; i < 7; i++) {
      const uint8_t hi = Wire.read();
      raw[i] = (int16_t)((hi << 8) | (uint8_t)Wire.read());
    }
    for (int i = 0; i < 3; i++) {
      s.acc[i] = raw[i] / 4096.0f;
      s.gyro[i] = raw[4 + i] / 32.8f;
    }
    s.ok = true;
    return s;
  }

 private:
  bool write(uint8_t reg, uint8_t value) {
    Wire.beginTransmission(addr_);
    Wire.write(reg);
    Wire.write(value);
    return Wire.endTransmission() == 0;
  }
  uint8_t addr_;
};
```

## `include/sim_imu.h`

Made-up walking for the `simulator` build.

```cpp
// Made-up walking for the "simulator" build: what the two MPU6050s would report. Every 5th
// stride is stiff and every 7th bends backwards, so both cues have something to do.
#pragma once
#include "brace_core.h"

class SimulatedLeg {
 public:
  /** Stand still, for the calibration step. */
  void stand(float seconds) { standFor_ = seconds; }

  void next(float dtS, ImuSample& thigh, ImuSample& shank) {
    float knee, thighDeg;
    if (standFor_ > 0) {
      standFor_ -= dtS;
      p_ = 0.3f;
      knee = 0;
      thighDeg = 3;
    } else {
      p_ += dtS / 1.1f;
      if (p_ >= 1) {
        p_ -= 1;
        stride_++;
      }
      const bool stiff = stride_ % 5 == 4;
      const bool hyper = !stiff && stride_ % 7 == 6;
      knee = 4 + 12 * bump(p_, 0.12f, 0.12f) + (stiff ? 32 : 60) * bump(p_, 0.76f, 0.2f) -
             (hyper ? 9 * bump(p_, 0.42f, 0.1f) : 0);
      thighDeg = 7 + 17 * cosf(6.2831853f * p_);
    }
    const float shankDeg = thighDeg - knee - 4;  // 4 deg strap error: calibration removes it
    if (!started_) {
      prevThigh_ = thighDeg;
      prevShank_ = shankDeg;
      started_ = true;
    }
    thigh = sample(THIGH_FORWARD, THIGH_UP, thighDeg, limit((thighDeg - prevThigh_) / dtS) + 1.5f);
    shank = sample(SHANK_FORWARD, SHANK_UP, shankDeg, limit((shankDeg - prevShank_) / dtS) - 2.0f);
    prevThigh_ = thighDeg;
    prevShank_ = shankDeg;
  }

 private:
  static float bump(float p, float centre, float width) {
    const float d = fabsf(p - centre);
    return d >= width ? 0 : 0.5f * (1 + cosf(3.1415927f * d / width));
  }
  static float limit(float dps) { return fmaxf(-1000, fminf(1000, dps)); }
  static ImuSample sample(Axis forward, Axis up, float deg, float gyro) {
    const Vec3 f = axisVector(forward), u = axisVector(up), side = cross(f, u);
    ImuSample s;
    for (int i = 0; i < 3; i++) {
      s.acc[i] = f.v[i] * sinf(deg / 57.29578f) + u.v[i] * cosf(deg / 57.29578f);
      s.gyro[i] = side.v[i] * gyro;
    }
    s.ok = true;
    return s;
  }
  float standFor_ = 3, p_ = 0, prevThigh_ = 0, prevShank_ = 0;
  uint32_t stride_ = 0;
  bool started_ = false;
};
```

## `include/protocol.h`

Bluetooth packet and commands. **Do not change.**

```cpp
// Smart Knee Orthosis BLE protocol v2.0 (docs/PROTOCOL.md): packet encoding, Control
// command decoding and the Status JSON. Plain C++ with no Arduino dependency, so it can be
// unit-tested on a PC. All multi-byte fields are little-endian.
#pragma once
#include <stddef.h>
#include <stdint.h>
#include <stdio.h>
#include <string.h>

#define SKO_SERVICE_UUID "6e400001-b5a3-f393-e0a9-e50e24dcca9e"
#define SKO_CONTROL_UUID "6e400002-b5a3-f393-e0a9-e50e24dcca9e"
#define SKO_DATA_UUID "6e400003-b5a3-f393-e0a9-e50e24dcca9e"
#define SKO_STATUS_UUID "6e400004-b5a3-f393-e0a9-e50e24dcca9e"
#define SKO_NAME_PREFIX "SKO-Brace-"

static const size_t SKO_PACKET_LENGTH = 20;
static const size_t SKO_STATUS_MAX = 100;

// Phase, event and flag values (plan 5.2).
enum : uint8_t { SKO_PHASE_UNKNOWN = 0, SKO_PHASE_STANCE = 1, SKO_PHASE_SWING = 2 };
enum : uint8_t {
  SKO_EVT_HEEL_STRIKE = 0x01,
  SKO_EVT_TOE_OFF = 0x02,
  SKO_EVT_STIFF_KNEE_CUE = 0x04,
  SKO_EVT_HYPER_CUE = 0x08,
};
enum : uint8_t {
  SKO_FLAG_CALIBRATED = 0x01,
  SKO_FLAG_FSR_FITTED = 0x02,
  SKO_FLAG_THIGH_IMU_ERROR = 0x04,
  SKO_FLAG_SHANK_IMU_ERROR = 0x08,
  SKO_FLAG_CUE_ENABLED = 0x10,
};

// Control opcodes (plan 5.3).
enum : uint8_t {
  SKO_OP_START_STREAM = 0x01,
  SKO_OP_STOP_STREAM = 0x02,
  SKO_OP_CALIBRATE_STANDING = 0x10,
  SKO_OP_SET_TARGETS = 0x20,
  SKO_OP_TEST_CUE = 0x30,
  SKO_OP_SET_RATE = 0x40,
};

/** One data packet in wire units (0.01 deg, 0.1 deg/s). */
struct SkoPacket {
  uint16_t seq;
  uint32_t t_ms;
  int16_t knee_cdeg;
  int16_t thigh_cdeg;
  int16_t shank_cdeg;
  int16_t shank_gyro_ddps;
  uint8_t phase;
  uint8_t events;
  uint8_t fsr_heel;
  uint8_t fsr_fore;
  uint8_t flags;
  uint8_t battery_pct;
};

static inline void sko_put_u16(uint8_t* p, uint16_t v) {
  p[0] = (uint8_t)(v & 0xff);
  p[1] = (uint8_t)(v >> 8);
}
static inline void sko_put_u32(uint8_t* p, uint32_t v) {
  for (int i = 0; i < 4; i++) p[i] = (uint8_t)(v >> (8 * i));
}
static inline int16_t sko_get_i16(const uint8_t* p) {
  return (int16_t)(uint16_t)(p[0] | (p[1] << 8));
}

/** Pack a packet into its 20 wire bytes. */
static inline void sko_encode_packet(const SkoPacket& s, uint8_t out[SKO_PACKET_LENGTH]) {
  sko_put_u16(out + 0, s.seq);
  sko_put_u32(out + 2, s.t_ms);
  sko_put_u16(out + 6, (uint16_t)s.knee_cdeg);
  sko_put_u16(out + 8, (uint16_t)s.thigh_cdeg);
  sko_put_u16(out + 10, (uint16_t)s.shank_cdeg);
  sko_put_u16(out + 12, (uint16_t)s.shank_gyro_ddps);
  out[14] = s.phase;
  out[15] = s.events;
  out[16] = s.fsr_heel;
  out[17] = s.fsr_fore;
  out[18] = s.flags;
  out[19] = s.battery_pct;
}

/** Degrees → 0.01 deg, rounded and clamped to int16 (the app rejects |angle| > 180). */
static inline int16_t sko_cdeg(float deg) {
  float v = deg * 100.0f;
  v = v < 0 ? v - 0.5f : v + 0.5f;
  if (v > 32767.0f) v = 32767.0f;
  if (v < -32768.0f) v = -32768.0f;
  return (int16_t)v;
}

/** deg/s → 0.1 deg/s, rounded and clamped. */
static inline int16_t sko_ddps(float dps) { return sko_cdeg(dps / 10.0f); }

enum SkoCmdError : int8_t {
  SKO_CMD_OK = 0,
  SKO_CMD_ERR_LENGTH = 1,
  SKO_CMD_ERR_OPCODE = 2,
  SKO_CMD_ERR_VALUE = 3,
};

/** A decoded Control write. `value` is the cue type (TEST_CUE) or rate in Hz (SET_RATE). */
struct SkoCommand {
  uint8_t opcode;
  int16_t swing_min_cdeg;
  int16_t hyper_limit_cdeg;
  uint8_t cue_mode;
  uint8_t intensity;
  uint8_t value;
};

static inline const char* sko_cmd_error_name(SkoCmdError e) {
  switch (e) {
    case SKO_CMD_OK: return "ok";
    case SKO_CMD_ERR_LENGTH: return "length";
    case SKO_CMD_ERR_OPCODE: return "opcode";
    default: return "value";
  }
}

/** Validate and decode a Control write, with the same rules as the app's decodeCommand. */
static inline SkoCmdError sko_decode_command(const uint8_t* b, size_t len, SkoCommand* out) {
  memset(out, 0, sizeof(*out));
  if (len == 0) return SKO_CMD_ERR_LENGTH;
  const uint8_t op = b[0];
  size_t expected;
  switch (op) {
    case SKO_OP_START_STREAM:
    case SKO_OP_STOP_STREAM:
    case SKO_OP_CALIBRATE_STANDING: expected = 1; break;
    case SKO_OP_SET_TARGETS: expected = 7; break;
    case SKO_OP_TEST_CUE:
    case SKO_OP_SET_RATE: expected = 2; break;
    default: return SKO_CMD_ERR_OPCODE;
  }
  if (len != expected) return SKO_CMD_ERR_LENGTH;
  out->opcode = op;
  switch (op) {
    case SKO_OP_SET_TARGETS: {
      const int16_t swing = sko_get_i16(b + 1);
      const int16_t hyper = sko_get_i16(b + 3);
      const uint8_t cue = b[5];
      const uint8_t intensity = b[6];
      // swing 20–70°, hyperextension limit −10 to +5°, cue mode 0–3, intensity 1–3
      if (swing < 2000 || swing > 7000 || hyper < -1000 || hyper > 500 || cue > 3 ||
          intensity < 1 || intensity > 3) {
        return SKO_CMD_ERR_VALUE;
      }
      out->swing_min_cdeg = swing;
      out->hyper_limit_cdeg = hyper;
      out->cue_mode = cue;
      out->intensity = intensity;
      break;
    }
    case SKO_OP_TEST_CUE:
      if (b[1] != 1 && b[1] != 2) return SKO_CMD_ERR_VALUE;
      out->value = b[1];
      break;
    case SKO_OP_SET_RATE:
      if (b[1] != 25 && b[1] != 50 && b[1] != 100) return SKO_CMD_ERR_VALUE;
      out->value = b[1];
      break;
    default:
      break;
  }
  return SKO_CMD_OK;
}

/** Status JSON, e.g. {"fw":"1.0.0","bat":87,"cal":1,"hz":50,"err":0}. Returns its length. */
static inline size_t sko_encode_status(char* out, size_t cap, const char* fw, uint8_t bat,
                                       bool cal, uint8_t hz, uint16_t err) {
  int n = snprintf(out, cap, "{\"fw\":\"%s\",\"bat\":%u,\"cal\":%u,\"hz\":%u,\"err\":%u}", fw,
                   (unsigned)bat, cal ? 1u : 0u, (unsigned)hz, (unsigned)err);
  if (n < 0) return 0;
  return (size_t)n < cap ? (size_t)n : cap - 1;
}
```
