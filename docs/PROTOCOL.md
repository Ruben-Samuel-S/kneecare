# Smart Knee Orthosis BLE Protocol v2.0

The contract between the ESP32 brace firmware and the web app. Source: `docs/SOFTWARE_PLAN.md`
Section 5. **Frozen on Day 1 (9 Dec 2026).** Any change needs both the hardware and software
side to agree, a version bump, and updated test vectors.

- Byte order: **little-endian** for every multi-byte field.
- Data packet: **exactly 20 bytes**, so it fits the default BLE ATT payload (23 − 3). No MTU
  change is needed.
- Test vectors: [`protocol-vectors.json`](protocol-vectors.json). Firmware and app must both
  pass every case.

## 1. GATT layout

| Item    | UUID                                   | Properties                       | Rate                                     |
| ------- | -------------------------------------- | -------------------------------- | ---------------------------------------- |
| Service | `6e400001-b5a3-f393-e0a9-e50e24dcca9e` | –                                | –                                        |
| Data    | `6e400003-b5a3-f393-e0a9-e50e24dcca9e` | Notify                           | 50 Hz (default; 25 / 100 via `SET_RATE`) |
| Control | `6e400002-b5a3-f393-e0a9-e50e24dcca9e` | Write (with or without response) | on demand                                |
| Status  | `6e400004-b5a3-f393-e0a9-e50e24dcca9e` | Read + Notify                    | 1 Hz                                     |

**Device name:** `SKO-Brace-XXXX`, where `XXXX` is the last 4 hex digits of the MAC (upper
case), for example `SKO-Brace-7F3A`. The service UUID must be in the advertisement so the app can
filter on it.

## 2. Data packet (20 bytes)

| Offset | Type | Field             | Unit / meaning                                    |
| -----: | ---- | ----------------- | ------------------------------------------------- |
|      0 | u16  | `seq`             | packet counter, +1 per packet, wraps 65535 → 0    |
|      2 | u32  | `t_ms`            | ms since boot                                     |
|      6 | i16  | `knee_cdeg`       | knee flexion, 0.01° (flexion +, hyperextension −) |
|      8 | i16  | `thigh_cdeg`      | thigh sagittal angle, 0.01°                       |
|     10 | i16  | `shank_cdeg`      | shank sagittal angle, 0.01°                       |
|     12 | i16  | `shank_gyro_ddps` | shank sagittal angular velocity, 0.1 °/s          |
|     14 | u8   | `phase`           | 0 unknown, 1 stance, 2 swing                      |
|     15 | u8   | `events`          | bit flags, see 2.1                                |
|     16 | u8   | `fsr_heel`        | 0–255 (0 if not fitted)                           |
|     17 | u8   | `fsr_fore`        | 0–255 (0 if not fitted)                           |
|     18 | u8   | `flags`           | bit flags, see 2.2                                |
|     19 | u8   | `battery_pct`     | 0–100                                             |

`knee = thigh − shank − zeroOffset`. The zero offset is set by `CALIBRATE_STANDING`.

### 2.1 `events` (set only on the packet where the event happens)

| Bit |   Mask | Meaning                            |
| --: | -----: | ---------------------------------- |
|   0 | `0x01` | heel strike                        |
|   1 | `0x02` | toe-off                            |
|   2 | `0x04` | stiff-knee cue fired               |
|   3 | `0x08` | hyperextension cue fired           |
| 4–7 |      – | reserved: send 0, receivers ignore |

### 2.2 `flags` (state, repeated in every packet)

| Bit |   Mask | Meaning                            |
| --: | -----: | ---------------------------------- |
|   0 | `0x01` | calibrated (standing zero set)     |
|   1 | `0x02` | FSR fitted                         |
|   2 | `0x04` | thigh IMU error                    |
|   3 | `0x08` | shank IMU error                    |
|   4 | `0x10` | cue enabled                        |
| 5–7 |      – | reserved: send 0, receivers ignore |

### 2.3 C layout for the firmware

```c
#include <stdint.h>

typedef struct __attribute__((packed)) {
  uint16_t seq;
  uint32_t t_ms;
  int16_t  knee_cdeg;
  int16_t  thigh_cdeg;
  int16_t  shank_cdeg;
  int16_t  shank_gyro_ddps;
  uint8_t  phase;
  uint8_t  events;
  uint8_t  fsr_heel;
  uint8_t  fsr_fore;
  uint8_t  flags;
  uint8_t  battery_pct;
} SkoPacket;

static_assert(sizeof(SkoPacket) == 20, "SkoPacket must be 20 bytes");
// The ESP32 is little-endian, so the struct can be sent as raw bytes.
```

Convert with rounding, not truncation: `knee_cdeg = (int16_t)lroundf(knee_deg * 100.0f)`.

### 2.4 Receiver validation rules (app side)

The app's parser **never throws**. A packet that breaks a rule is counted as a bad packet and
dropped; it is never shown to the user as an error.

| Rule                                          | Error code |
| --------------------------------------------- | ---------- |
| Length must be exactly 20 bytes               | `length`   |
| `phase` must be 0, 1 or 2                     | `phase`    |
| `battery_pct` must be ≤ 100                   | `battery`  |
| `knee`, `thigh`, `shank` must be within ±180° | `range`    |

Reserved bits are masked off, not rejected, so that future firmware can add flags without
breaking older apps.

### 2.5 Sequence numbers and drops

The app counts drops from gaps in `seq`, using modulo-65536 arithmetic:

```
delta = (seq − prevSeq) mod 65536
delta == 1      → in order
delta == 0      → duplicate (ignored for drop count)
1 < delta < 32768 → delta − 1 packets dropped
delta ≥ 32768   → out of order or device restart: no drop counted, resync
```

So `65534, 65535, 0, 1` has 0 drops and `65534, 1` has 2 drops.

## 3. Control commands (Control characteristic, write)

The first byte is the opcode. Multi-byte values are little-endian.

| Opcode | Name                 | Payload                                                                     | Total length |
| ------ | -------------------- | --------------------------------------------------------------------------- | -----------: |
| `0x01` | `START_STREAM`       | –                                                                           |            1 |
| `0x02` | `STOP_STREAM`        | –                                                                           |            1 |
| `0x10` | `CALIBRATE_STANDING` | – (device averages 3 s, sets zero)                                          |            1 |
| `0x20` | `SET_TARGETS`        | i16 `swing_min_cdeg`, i16 `hyper_limit_cdeg`, u8 `cue_mode`, u8 `intensity` |            7 |
| `0x30` | `TEST_CUE`           | u8 `type` (1 vibration, 2 audio)                                            |            2 |
| `0x40` | `SET_RATE`           | u8 `hz` (25, 50 or 100)                                                     |            2 |

- `cue_mode`: 0 off, 1 vibration, 2 audio, 3 both.
- `intensity`: 1 to 3.
- App-side limits (Section 3.2 of the plan): `swing_min` 20° to 70°, `hyper_limit` −10° to +5°.
  The app refuses to encode values outside these limits.
- Firmware should ignore a command with an unknown opcode or a wrong length, and may report it
  through the Status `err` field.

Examples (hex, wire order):

| Command                                       | Bytes                  |
| --------------------------------------------- | ---------------------- |
| `START_STREAM`                                | `01`                   |
| `SET_TARGETS` 40°, 0°, vibration, intensity 2 | `20 a0 0f 00 00 01 02` |
| `SET_TARGETS` 25.5°, −5°, both, intensity 3   | `20 f6 09 0c fe 03 03` |
| `TEST_CUE` vibration                          | `30 01`                |
| `SET_RATE` 100 Hz                             | `40 64`                |

## 4. Status (Status characteristic, read + notify, 1 Hz)

UTF-8 JSON, at most 100 bytes:

```json
{ "fw": "1.0.0", "bat": 87, "cal": 1, "hz": 50, "err": 0 }
```

| Key   | Type      | Meaning                   |
| ----- | --------- | ------------------------- |
| `fw`  | string    | firmware version (semver) |
| `bat` | int 0–100 | battery %                 |
| `cal` | 0 / 1     | calibrated                |
| `hz`  | int       | current data rate         |
| `err` | int ≥ 0   | last error code, 0 = none |

Unknown keys are ignored, so firmware may add keys as long as the total stays ≤ 100 bytes.

## 5. Session start sequence

1. App scans with a filter on the service UUID (or name prefix `SKO-Brace-`) and connects.
2. App reads Status, then subscribes to Status and Data notifications.
3. App writes `SET_TARGETS` for the selected patient, then `START_STREAM`.
4. Firmware streams Data at the current rate until `STOP_STREAM` or disconnect.
5. On disconnect the firmware stops streaming and keeps its targets and calibration in RAM.

## 6. Test vectors

[`protocol-vectors.json`](protocol-vectors.json) contains:

- `packets`: 12 valid packets (normal stance, heel strike, swing peak, toe-off, stiff-knee cue,
  hyperextension, IMU error, FSR fitted, seq wrap ×2, boot, reserved bits) with raw `fields` and
  `decoded` values.
- `invalidPackets`: packets the parser must reject, with the expected error code.
- `sequences`: seq lists with the expected drop and duplicate counts.
- `commands` / `invalidCommands`: Control writes with decoded meaning, or the expected error.
- `status` / `invalidStatus`: Status JSON examples.

Decoded angles are `cdeg / 100`, gyro is `ddps / 10`. Compare floats with a tolerance of
0.005.
