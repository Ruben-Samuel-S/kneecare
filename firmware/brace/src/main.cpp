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
