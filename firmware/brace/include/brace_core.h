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
