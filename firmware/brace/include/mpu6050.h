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
