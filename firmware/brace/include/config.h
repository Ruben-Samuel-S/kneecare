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
