# firmware/

ESP32 firmware (hardware track, Section 11).

- `dummy_ble/dummy_ble.ino`: dummy BLE firmware streaming protocol v2.0 packets (Prompt 5).
- Real firmware with IMU fusion, gait events and cues follows from the hardware team.

All firmware must follow `docs/PROTOCOL.md` and pass `docs/protocol-vectors.json`.
