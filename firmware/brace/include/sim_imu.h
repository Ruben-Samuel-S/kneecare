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
