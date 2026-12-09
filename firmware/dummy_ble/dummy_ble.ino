// KNEECARE dummy brace firmware (Prompt 5) for an ESP32 with the Arduino core.
//
// Advertises "SKO-Brace-XXXX" (last 4 hex digits of the MAC) and implements BLE protocol
// v2.0 (docs/PROTOCOL.md) with a synthetic gait, so the web app can be tested end to end
// before the real sensors are ready:
//   - Data    (notify): 20-byte packets at 50 Hz (25/100 Hz via SET_RATE) after START_STREAM
//   - Status  (read + notify, 1 Hz): {"fw":"0.1.0-dummy","bat":87,"cal":1,"hz":50,"err":0}
//   - Control (write): every opcode is decoded, validated and logged to Serial (115200 baud)
// At boot it self-tests the encoder and decoder against docs/protocol-vectors.json (copied
// into protocol_vectors.h by `npm run firmware:vectors`); a failure sets "err":1 in Status.
//
// Synthetic gait: ~55 strides/min, swing peak ~62°. Every 5th stride is stiff (peak ~36°)
// and every 7th dips into hyperextension (~−4°) in mid-stance, so the app's fault detection
// and the cue event bits have something to show. CALIBRATE_STANDING makes the dummy stand
// still for 4.5 s: it averages the first 3 s as the standing zero (like the real brace).

#include <Arduino.h>
#include <BLE2902.h>
#include <BLEDevice.h>
#include <BLEServer.h>
#include <BLEUtils.h>
#include <math.h>

#include "protocol.h"
#include "protocol_vectors.h"

static const char* FW_VERSION = "0.1.0-dummy";
static const uint32_t STRIDE_MS = 1100;           // one gait cycle
static const float TOE_OFF_P = 0.60f;             // stance 60 %, swing 40 %
static const float MOUNT_OFFSET_DEG = 4.0f;       // strap error that calibration removes
static const uint32_t CAL_AVERAGE_MS = 3000;      // CALIBRATE_STANDING averages 3 s...
static const uint32_t CAL_STAND_MS = 4500;        // ...and the dummy stands a bit longer
static const uint32_t BATTERY_DRAIN_MS = 120000;  // −1 % every 2 minutes
static const uint32_t STATUS_MS = 1000;

// ── State ───────────────────────────────────────────────────────────────────────────

static BLEServer* g_server = nullptr;
static BLECharacteristic* g_data = nullptr;
static BLECharacteristic* g_status = nullptr;
static BLECharacteristic* g_control = nullptr;
static char g_name[20];

static volatile bool g_connected = false;
static volatile bool g_streaming = false;
static volatile bool g_restartAdvertising = false;
static volatile bool g_statusDirty = true;

// Targets (plan 5.3) in wire units.
static volatile int16_t g_swingMinCdeg = 4000;
static volatile int16_t g_hyperLimitCdeg = 0;
static volatile uint8_t g_cueMode = 1;
static volatile uint8_t g_intensity = 2;
static volatile uint8_t g_rateHz = 50;

static volatile bool g_calRequested = false;
static bool g_calibrated = false;
static float g_zeroDeg = 0;  // subtracted from the raw knee angle
static uint8_t g_battery = 100;
static uint16_t g_errorCode = 0;

// Gait simulator.
static uint16_t g_seq = 0;
static float g_p = 0;  // position in the current stride, 0–1
static uint32_t g_stride = 0;
static float g_swingPeak = 0;  // highest knee angle in this stride's swing (deg)
static bool g_hyperCued = false;
static float g_prevShank = 0;
static bool g_havePrev = false;
static uint32_t g_standUntil = 0;  // >0 while standing for calibration
static uint32_t g_calEndsAt = 0;
static double g_calSum = 0;
static uint32_t g_calN = 0;
static uint32_t g_drainMs = 0;

// ── Helpers ─────────────────────────────────────────────────────────────────────────

/** Raised-cosine bump: 1 at `c`, 0 beyond ±w. */
static float bump(float p, float c, float w) {
  float d = fabsf(p - c);
  return d >= w ? 0.0f : 0.5f * (1.0f + cosf(PI * d / w));
}

static float noise(float sd) { return sd * ((float)random(-1000, 1001) / 1000.0f); }

static void logCommand(const char* what) {
  Serial.printf("[%lu ms] CONTROL %s\n", (unsigned long)millis(), what);
}

static void publishStatus() {
  char json[SKO_STATUS_MAX + 1];
  size_t n = sko_encode_status(json, sizeof json, FW_VERSION, g_battery, g_calibrated, g_rateHz,
                               g_errorCode);
  g_status->setValue((uint8_t*)json, n);
  if (g_connected) g_status->notify();
}

// ── Control commands ────────────────────────────────────────────────────────────────

static void handleControl(const uint8_t* bytes, size_t len) {
  SkoCommand cmd;
  SkoCmdError err = sko_decode_command(bytes, len, &cmd);
  if (err != SKO_CMD_OK) {
    Serial.printf("[%lu ms] CONTROL rejected (%s), %u bytes\n", (unsigned long)millis(),
                  sko_cmd_error_name(err), (unsigned)len);
    return;
  }
  char line[96];
  switch (cmd.opcode) {
    case SKO_OP_START_STREAM:
      g_streaming = true;
      logCommand("START_STREAM");
      break;
    case SKO_OP_STOP_STREAM:
      g_streaming = false;
      logCommand("STOP_STREAM");
      break;
    case SKO_OP_CALIBRATE_STANDING:
      g_calRequested = true;
      logCommand("CALIBRATE_STANDING (stand still, averaging 3 s)");
      break;
    case SKO_OP_SET_TARGETS:
      g_swingMinCdeg = cmd.swing_min_cdeg;
      g_hyperLimitCdeg = cmd.hyper_limit_cdeg;
      g_cueMode = cmd.cue_mode;
      g_intensity = cmd.intensity;
      snprintf(line, sizeof line, "SET_TARGETS swing>=%.2f limit=%.2f cue=%u intensity=%u",
               cmd.swing_min_cdeg / 100.0, cmd.hyper_limit_cdeg / 100.0, cmd.cue_mode,
               cmd.intensity);
      logCommand(line);
      break;
    case SKO_OP_TEST_CUE:
      snprintf(line, sizeof line, "TEST_CUE %s", cmd.value == 1 ? "vibration" : "audio");
      logCommand(line);
#ifdef LED_BUILTIN
      digitalWrite(LED_BUILTIN, HIGH);
      delay(150);  // short blink stands in for the motor / buzzer
      digitalWrite(LED_BUILTIN, LOW);
#endif
      break;
    case SKO_OP_SET_RATE:
      g_rateHz = cmd.value;
      snprintf(line, sizeof line, "SET_RATE %u Hz", cmd.value);
      logCommand(line);
      g_statusDirty = true;
      break;
  }
}

class ServerCallbacks : public BLEServerCallbacks {
  void onConnect(BLEServer*) {
    g_connected = true;
    g_statusDirty = true;
    Serial.println("Central connected");
  }
  void onDisconnect(BLEServer*) {
    g_connected = false;
    g_streaming = false;
    g_restartAdvertising = true;
    Serial.println("Central disconnected");
  }
};

class ControlCallbacks : public BLECharacteristicCallbacks {
  void onWrite(BLECharacteristic* c) {
    // getValue() is std::string on core 2.x and String on 3.x: both have c_str()/length().
    auto v = c->getValue();
    handleControl((const uint8_t*)v.c_str(), v.length());
  }
};

// ── Synthetic gait ──────────────────────────────────────────────────────────────────

static void step(uint32_t dtMs, SkoPacket& out) {
  const uint32_t now = millis();
  uint8_t events = 0;
  uint8_t phase;
  float kneeTrue, thigh;

  if (g_calRequested) {
    g_calRequested = false;
    g_standUntil = now + CAL_STAND_MS;
    g_calEndsAt = now + CAL_AVERAGE_MS;
    g_calSum = 0;
    g_calN = 0;
  }

  if (g_standUntil) {
    // Standing still: knee ~0°, tiny sway, so the app's stillness check passes.
    kneeTrue = 0.3f * sinf(now / 600.0f) + noise(0.05f);
    thigh = 3.0f + 0.3f * sinf(now / 900.0f);
    phase = SKO_PHASE_STANCE;
    if ((int32_t)(now - g_standUntil) >= 0) {
      g_standUntil = 0;
      g_p = 0;
      g_havePrev = false;
    }
  } else {
    const float prevP = g_p;
    g_p += (float)dtMs / STRIDE_MS;
    if (g_p >= 1.0f) {
      // Heel strike: close the stride (stiff-knee cue if its swing stayed below target).
      g_p -= 1.0f;
      events |= SKO_EVT_HEEL_STRIKE;
      if (g_cueMode != 0 && g_swingPeak * 100.0f < g_swingMinCdeg) {
        events |= SKO_EVT_STIFF_KNEE_CUE;
        Serial.printf("CUE stiff knee: peak %.1f < target %.1f\n", g_swingPeak,
                      g_swingMinCdeg / 100.0f);
      }
      g_stride++;
      g_swingPeak = 0;
      g_hyperCued = false;
    } else if (prevP < TOE_OFF_P && g_p >= TOE_OFF_P) {
      events |= SKO_EVT_TOE_OFF;
    }
    const bool stiff = g_stride % 5 == 4;
    const bool hyper = !stiff && g_stride % 7 == 6;
    const float swing = stiff ? 32.0f : 58.0f;
    kneeTrue = 4.0f + 12.0f * bump(g_p, 0.12f, 0.12f) + swing * bump(g_p, 0.76f, 0.2f) +
               (hyper ? -8.5f * bump(g_p, 0.42f, 0.1f) : 0.0f) + noise(0.15f);
    thigh = 7.0f + 17.0f * cosf(2.0f * PI * g_p) + noise(0.1f);
    phase = g_p < TOE_OFF_P ? SKO_PHASE_STANCE : SKO_PHASE_SWING;
    if (phase == SKO_PHASE_SWING && kneeTrue > g_swingPeak) g_swingPeak = kneeTrue;
    if (phase == SKO_PHASE_STANCE && g_cueMode != 0 && !g_hyperCued &&
        kneeTrue * 100.0f < g_hyperLimitCdeg) {
      g_hyperCued = true;
      events |= SKO_EVT_HYPER_CUE;
      Serial.printf("CUE hyperextension: knee %.1f < limit %.1f\n", kneeTrue,
                    g_hyperLimitCdeg / 100.0f);
    }
  }

  // The sensor sees the strap error until standing calibration removes it.
  const float raw = kneeTrue + MOUNT_OFFSET_DEG;
  if (g_calEndsAt) {
    g_calSum += raw;
    g_calN++;
    if ((int32_t)(now - g_calEndsAt) >= 0) {
      g_zeroDeg = (float)(g_calSum / (g_calN ? g_calN : 1));
      g_calibrated = true;
      g_calEndsAt = 0;
      g_statusDirty = true;
      Serial.printf("Calibrated: standing zero %.2f deg\n", g_zeroDeg);
    }
  }
  const float knee = raw - (g_calibrated ? g_zeroDeg : 0.0f);
  const float shank = thigh - knee;
  const float gyro = g_havePrev ? (shank - g_prevShank) * 1000.0f / dtMs : 0.0f;
  g_prevShank = shank;
  g_havePrev = true;

  g_drainMs += dtMs;
  if (g_drainMs >= BATTERY_DRAIN_MS) {
    g_drainMs -= BATTERY_DRAIN_MS;
    if (g_battery > 5) g_battery--;
    g_statusDirty = true;
  }

  uint8_t flags = 0;
  if (g_calibrated) flags |= SKO_FLAG_CALIBRATED;
  if (g_cueMode != 0) flags |= SKO_FLAG_CUE_ENABLED;

  out.seq = g_seq++;  // wraps at 65535
  out.t_ms = now;
  out.knee_cdeg = sko_cdeg(knee);
  out.thigh_cdeg = sko_cdeg(thigh);
  out.shank_cdeg = sko_cdeg(shank);
  out.shank_gyro_ddps = sko_ddps(gyro);
  out.phase = phase;
  out.events = events;
  out.fsr_heel = 0;  // FSR not fitted on the dummy
  out.fsr_fore = 0;
  out.flags = flags;
  out.battery_pct = g_battery;
}

// ── Self-test against docs/protocol-vectors.json ────────────────────────────────────

static bool selfTest() {
  int failures = 0;
  uint8_t buf[SKO_PACKET_LENGTH];
  for (size_t i = 0; i < SKO_PACKET_VECTOR_COUNT; i++) {
    const SkoPacketVector& v = SKO_PACKET_VECTORS[i];
    sko_encode_packet(v.fields, buf);
    if (memcmp(buf, v.hex, SKO_PACKET_LENGTH) != 0) {
      Serial.printf("  FAIL packet %s\n", v.name);
      failures++;
    }
  }
  for (size_t i = 0; i < SKO_COMMAND_VECTOR_COUNT; i++) {
    const SkoCommandVector& v = SKO_COMMAND_VECTORS[i];
    SkoCommand got;
    SkoCmdError err = sko_decode_command(v.bytes, v.len, &got);
    const SkoCommand& e = v.expected;
    bool ok = err == v.error;
    if (ok && err == SKO_CMD_OK) {
      ok = got.opcode == e.opcode && got.swing_min_cdeg == e.swing_min_cdeg &&
           got.hyper_limit_cdeg == e.hyper_limit_cdeg && got.cue_mode == e.cue_mode &&
           got.intensity == e.intensity && got.value == e.value;
    }
    if (!ok) {
      Serial.printf("  FAIL command %s (got %s, want %s)\n", v.name, sko_cmd_error_name(err),
                    sko_cmd_error_name(v.error));
      failures++;
    }
  }
  for (size_t i = 0; i < SKO_STATUS_VECTOR_COUNT; i++) {
    const SkoStatusVector& v = SKO_STATUS_VECTORS[i];
    char json[SKO_STATUS_MAX + 1];
    sko_encode_status(json, sizeof json, v.fw, v.bat, v.cal != 0, v.hz, v.err);
    if (strcmp(json, v.json) != 0) {
      Serial.printf("  FAIL status %s\n", v.json);
      failures++;
    }
  }
  const size_t total = SKO_PACKET_VECTOR_COUNT + SKO_COMMAND_VECTOR_COUNT + SKO_STATUS_VECTOR_COUNT;
  Serial.printf("Protocol self-test: %u/%u vectors passed\n", (unsigned)(total - failures),
                (unsigned)total);
  return failures == 0;
}

// ── Arduino entry points ────────────────────────────────────────────────────────────

void setup() {
  Serial.begin(115200);
  delay(200);
#ifdef LED_BUILTIN
  pinMode(LED_BUILTIN, OUTPUT);
#endif
  randomSeed(esp_random());

  if (!selfTest()) g_errorCode = 1;

  const uint64_t mac = ESP.getEfuseMac();  // bytes in little-endian order
  snprintf(g_name, sizeof g_name, SKO_NAME_PREFIX "%02X%02X", (unsigned)((mac >> 32) & 0xff),
           (unsigned)((mac >> 40) & 0xff));
  Serial.printf("KNEECARE dummy brace %s, firmware %s\n", g_name, FW_VERSION);

  BLEDevice::init(g_name);
  g_server = BLEDevice::createServer();
  g_server->setCallbacks(new ServerCallbacks());
  BLEService* service = g_server->createService(SKO_SERVICE_UUID);

  g_data = service->createCharacteristic(SKO_DATA_UUID, BLECharacteristic::PROPERTY_NOTIFY);
  g_data->addDescriptor(new BLE2902());
  g_control = service->createCharacteristic(
      SKO_CONTROL_UUID, BLECharacteristic::PROPERTY_WRITE | BLECharacteristic::PROPERTY_WRITE_NR);
  g_control->setCallbacks(new ControlCallbacks());
  g_status = service->createCharacteristic(
      SKO_STATUS_UUID, BLECharacteristic::PROPERTY_READ | BLECharacteristic::PROPERTY_NOTIFY);
  g_status->addDescriptor(new BLE2902());
  publishStatus();

  service->start();
  BLEAdvertising* adv = BLEDevice::getAdvertising();
  adv->addServiceUUID(SKO_SERVICE_UUID);
  adv->setScanResponse(true);  // the 128-bit UUID fills the advert; the name goes here
  BLEDevice::startAdvertising();
  Serial.println("Advertising");
}

void loop() {
  static uint32_t nextSample = 0;
  static uint32_t nextStatus = 0;
  const uint32_t now = millis();

  if (g_restartAdvertising) {
    g_restartAdvertising = false;
    delay(200);
    BLEDevice::startAdvertising();
    Serial.println("Advertising again");
  }

  if (g_connected && g_streaming) {
    const uint32_t period = 1000 / g_rateHz;
    if ((int32_t)(now - nextSample) >= 0) {
      // Fixed cadence; after a stall, restart from now rather than bursting.
      nextSample = (int32_t)(now - nextSample) > 1000 ? now + period : nextSample + period;
      SkoPacket p;
      step(period, p);
      uint8_t bytes[SKO_PACKET_LENGTH];
      sko_encode_packet(p, bytes);
      g_data->setValue(bytes, SKO_PACKET_LENGTH);
      g_data->notify();
    }
  } else {
    nextSample = now;
  }

  if (g_statusDirty || (int32_t)(now - nextStatus) >= 0) {
    g_statusDirty = false;
    nextStatus = now + STATUS_MS;
    publishStatus();
  }

  delay(1);
}
