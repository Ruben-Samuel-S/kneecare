// Gait maths: angle filter, gait events, strides and fault rules (plan Section 6).
// The same logic as src/core/analysis in the web app. Plain C++, no Arduino code.
#pragma once
#include <math.h>
#include <stdint.h>

static const int32_t NEVER = -1000000000;  // "long ago", in ms

static inline float wrap180(float deg) {
  while (deg > 180.0f) deg -= 360.0f;
  while (deg < -180.0f) deg += 360.0f;
  return deg;
}

// ── Complementary filter: angle = a*(angle + gyro*dt) + (1-a)*accAngle ──────────────
class ComplementaryFilter {
 public:
  void reset() { started_ = false; }
  float update(float gyroDps, float accFwdG, float accUpG, float dtS, float alpha) {
    const float acc = atan2f(accFwdG, accUpG) * 57.29578f;
    if (!started_) {
      started_ = true;
      return angle_ = acc;
    }
    const float predicted = angle_ + gyroDps * dtS;
    angle_ = wrap180(predicted + (1.0f - alpha) * wrap180(acc - predicted));
    return angle_;
  }
  float angle() const { return angle_; }

 private:
  float angle_ = 0;
  bool started_ = false;
};

// ── Gait events from the shank gyro ─────────────────────────────────────────────────
enum GaitEventType : uint8_t { EV_TOE_OFF, EV_MID_SWING, EV_HEEL_STRIKE };
struct GaitPoint {
  int32_t t;
  float gyro;
  uint32_t index;
};
struct GaitEvent {
  GaitEventType type;
  GaitPoint at;
};
struct GaitEvents {
  GaitEvent list[8];
  int n = 0;
  void add(GaitEventType type, const GaitPoint& at) {
    if (n < 8) list[n++] = {type, at};
  }
};

struct HistorySample {
  int32_t t;
  float gyro, knee;
  uint8_t fsr;
};

class GaitDetector {
 public:
  static constexpr float MIN_PEAK_DPS = 100;    // lowest mid-swing threshold
  static constexpr float PEAK_FRACTION = 0.5f;  // of the median of recent peaks
  static constexpr float HS_HYSTERESIS_DPS = 20;
  static const int PEAKS = 7;
  static const int32_t REFRACTORY_MS = 300;
  static const int32_t TOE_OFF_LOOKBACK_MS = 600;
  static const int32_t HS_TIMEOUT_MS = 500;
  static const int32_t FSR_BEFORE_MS = 80;
  static const int32_t FSR_AFTER_MS = 150;
  static const uint8_t FSR_LOADED = 30;
  static const uint32_t HISTORY = 1024;  // 10 s at 100 Hz

  void push(int32_t t, float gyro, float knee, uint8_t fsrHeel, bool fsrFitted, GaitEvents& out) {
    const uint32_t index = count_++;
    hist_[index % HISTORY] = {t, gyro, knee, fsrHeel};
    fsrFitted_ = fsrFitted;
    settleHeelStrike(t, out);
    step({t, gyro, index}, t, out);
    if (state_ == SEEK_PEAK) recoverMissedPeak(t, out);
  }

  /** The shank is swinging forward: from the start of the gyro peak to heel strike. */
  bool swinging() const { return state_ != SEEK_PEAK; }
  uint32_t oldest() const { return count_ > HISTORY ? count_ - HISTORY : 0; }
  const HistorySample& at(uint32_t index) const { return hist_[index % HISTORY]; }

 private:
  enum State : uint8_t { SEEK_PEAK, IN_PEAK, SEEK_NEGATIVE, TRACK_MINIMUM };

  static float median(const float* v, int n) {
    float s[PEAKS];
    for (int i = 0; i < n; i++) {
      int j = i;
      for (; j > 0 && s[j - 1] > v[i]; j--) s[j] = s[j - 1];
      s[j] = v[i];
    }
    return n % 2 ? s[n / 2] : 0.5f * (s[n / 2 - 1] + s[n / 2]);
  }
  static void remember(float* v, int& n, float x) {
    if (n == PEAKS) {
      for (int i = 1; i < PEAKS; i++) v[i - 1] = v[i];
      n--;
    }
    v[n++] = x;
  }
  float threshold() const {
    const float m = nPeaks_ ? PEAK_FRACTION * median(peaks_, nPeaks_) : 0;
    return fmaxf(m, MIN_PEAK_DPS);
  }

  void step(const GaitPoint& p, int32_t now, GaitEvents& out) {
    switch (state_) {
      case SEEK_PEAK:
        if (p.gyro > threshold()) {
          state_ = IN_PEAK;
          peak_ = p;
        } else if (p.gyro > MIN_PEAK_DPS && (!haveCandidate_ || p.gyro > candidate_.gyro)) {
          candidate_ = p;
          haveCandidate_ = true;
        }
        break;
      case IN_PEAK:
        if (p.gyro > peak_.gyro) peak_ = p;
        if (p.gyro < 0.5f * threshold()) confirmPeak(out);
        break;
      case SEEK_NEGATIVE:
        if (p.t - peak_.t > HS_TIMEOUT_MS) {
          state_ = SEEK_PEAK;
        } else if (p.gyro < 0) {
          state_ = TRACK_MINIMUM;
          minimum_ = p;
        }
        break;
      case TRACK_MINIMUM:
        if (p.gyro < minimum_.gyro) minimum_ = p;
        if (p.gyro > minimum_.gyro + HS_HYSTERESIS_DPS || p.t - peak_.t > HS_TIMEOUT_MS) {
          state_ = SEEK_PEAK;
          haveCandidate_ = false;
          lastHeelStrikeT_ = minimum_.t;
          if (fsrFitted_) {
            pending_ = true;  // wait for the foot sensor
            settleHeelStrike(now, out);
          } else {
            out.add(EV_HEEL_STRIKE, minimum_);
          }
        }
        break;
    }
  }

  void confirmPeak(GaitEvents& out) {
    if (peak_.t - lastPeakT_ < REFRACTORY_MS) {
      state_ = SEEK_PEAK;
      return;
    }
    const int32_t interval = peak_.t - lastPeakT_;
    if (interval < 4000) remember(intervals_, nIntervals_, (float)interval);
    lastPeakT_ = peak_.t;
    haveCandidate_ = false;
    remember(peaks_, nPeaks_, peak_.gyro);

    // Toe-off: the most negative gyro just before the peak.
    int32_t from = peak_.t - TOE_OFF_LOOKBACK_MS;
    if (lastHeelStrikeT_ + 50 > from) from = lastHeelStrikeT_ + 50;
    bool found = false;
    GaitPoint toeOff = {0, 0, 0};
    for (uint32_t i = oldest(); i < count_; i++) {
      const HistorySample& h = at(i);
      if (h.t >= peak_.t) break;
      if (h.t > from && h.gyro < 0 && (!found || h.gyro < toeOff.gyro)) {
        toeOff = {h.t, h.gyro, i};
        found = true;
      }
    }
    if (found) out.add(EV_TOE_OFF, toeOff);
    out.add(EV_MID_SWING, peak_);
    state_ = SEEK_NEGATIVE;
  }

  /** Swing suddenly much slower (normal -> stiff knee): accept the best smaller peak. */
  void recoverMissedPeak(int32_t now, GaitEvents& out) {
    if (!haveCandidate_ || nIntervals_ < 2) return;
    const float expected = median(intervals_, nIntervals_);
    const GaitPoint c = candidate_;
    if (now - lastPeakT_ < 1.6f * expected || now - c.t < 0.5f * expected) return;
    haveCandidate_ = false;
    peak_ = c;
    confirmPeak(out);
    if (state_ != SEEK_NEGATIVE) return;
    for (uint32_t i = c.index + 1; i < count_; i++) {
      step({at(i).t, at(i).gyro, i}, now, out);
      if (state_ == SEEK_PEAK) break;
    }
  }

  /** With a foot sensor: move heel strike to the moment the heel is loaded. */
  void settleHeelStrike(int32_t now, GaitEvents& out) {
    if (!pending_ || now < minimum_.t + FSR_AFTER_MS) return;
    pending_ = false;
    GaitPoint hs = minimum_;
    int previous = -1;
    for (uint32_t i = oldest(); i < count_; i++) {
      const HistorySample& h = at(i);
      if (h.t > minimum_.t + FSR_AFTER_MS) break;
      if (h.t >= minimum_.t - FSR_BEFORE_MS && previous >= 0 && previous < FSR_LOADED &&
          h.fsr >= FSR_LOADED) {
        hs = {h.t, h.gyro, i};
        lastHeelStrikeT_ = h.t;
        break;
      }
      previous = h.fsr;
    }
    out.add(EV_HEEL_STRIKE, hs);
  }

  HistorySample hist_[HISTORY];
  uint32_t count_ = 0;
  State state_ = SEEK_PEAK;
  GaitPoint peak_ = {0, 0, 0}, minimum_ = {0, 0, 0}, candidate_ = {0, 0, 0};
  bool haveCandidate_ = false, pending_ = false, fsrFitted_ = false;
  int32_t lastPeakT_ = NEVER, lastHeelStrikeT_ = NEVER;
  float peaks_[PEAKS], intervals_[PEAKS];
  int nPeaks_ = 0, nIntervals_ = 0;
};

// ── Hyperextension: below the limit in stance for 40 ms; re-arms 2 deg above it ─────
class HyperextensionDetector {
 public:
  bool push(int32_t t, float knee, float limit, bool inStance) {
    if (inStance && knee < limit) {
      if (!below_) {
        below_ = true;
        since_ = t;
      }
      if (armed_ && t - since_ >= 40) {
        armed_ = false;
        return true;
      }
      return false;
    }
    below_ = false;
    if (knee > limit + 2.0f) armed_ = true;
    return false;
  }

 private:
  bool below_ = false, armed_ = true;
  int32_t since_ = 0;
};
