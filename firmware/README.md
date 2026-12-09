# firmware/

ESP32 firmware (hardware track, plan Section 11). All firmware must follow
`docs/PROTOCOL.md` and pass `docs/protocol-vectors.json`.

## dummy_ble (Prompt 5)

A stand-in brace for testing the web app end to end before the sensors are ready. It
advertises `SKO-Brace-XXXX`, streams protocol v2.0 packets at 50 Hz with a synthetic gait
(normal strides, every 5th stiff, every 7th with hyperextension), sends Status at 1 Hz and
handles every Control opcode, logging each to Serial.

| File                 | What it is                                                       |
| -------------------- | ---------------------------------------------------------------- |
| `dummy_ble.ino`      | The sketch: BLE service, gait simulator, Control handling        |
| `protocol.h`         | Packet encoder, command decoder, Status JSON (no Arduino deps)   |
| `protocol_vectors.h` | Generated from `docs/protocol-vectors.json`: do not edit by hand |

### Flash it

1. Arduino IDE 2 → Boards Manager → install **esp32** by Espressif (2.x or 3.x).
2. Open `firmware/dummy_ble/dummy_ble.ino`, pick your board (e.g. _ESP32 Dev Module_) and port.
3. Upload, then open the Serial Monitor at **115200** baud. You should see:
   ```
   Protocol self-test: 31/31 vectors passed
   KNEECARE dummy brace SKO-Brace-1A2B, firmware 0.1.0-dummy
   Advertising
   ```
4. In Chrome or Edge, open the app → **Connect brace** → pick `SKO-Brace-…`.

If the self-test reports a failure, Status carries `"err":1` and the Device page shows it.

### Commands it logs

`START_STREAM`, `STOP_STREAM`, `CALIBRATE_STANDING` (stands still 4.5 s, averages the first
3 s as the zero), `SET_TARGETS` (used for the stiff-knee / hyperextension cue bits),
`TEST_CUE` (blinks `LED_BUILTIN`), `SET_RATE` (25 / 50 / 100 Hz). Invalid writes are logged
as rejected with the reason (`length`, `opcode`, `value`), like the app's decoder.

### After changing the vectors

```
npm run firmware:vectors
```

regenerates `protocol_vectors.h`; a unit test fails if it is out of date.
