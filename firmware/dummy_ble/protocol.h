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
