#pragma once
#include <atomic>
#include "meter.h"

namespace livekit_client_plugin {
// One short measurement window per generation. Close is terminal even when
// the controller cancels before the first Open reaches the platform thread.
class ProbeGate {
 public:
  enum class Phase { Ready, Sampling, Closed };
  explicit ProbeGate(int generation) : generation_(generation) {}
  bool Open(int generation) {
    if (generation != generation_) return false;
    auto expected = Phase::Ready;
    return phase_.compare_exchange_strong(expected, Phase::Sampling) ||
           expected == Phase::Sampling;
  }
  bool Close(int generation) {
    if (generation != generation_) return false;
    phase_.store(Phase::Closed);
    return true;
  }
  Phase phase() const { return phase_.load(); }

 private:
  const int generation_;
  std::atomic<Phase> phase_{Phase::Ready};
  static_assert(std::atomic<Phase>::is_always_lock_free);
};

// One writer per track, read only after RemoveSink. Count callbacks outside
// the window without accessing their samples.
struct GatedMeter {
  Meter signal;
  int before = 0, after = 0;

  void Push(const ProbeGate& gate, const void* data, int bits, int hz,
            size_t channels, size_t count) {
    switch (gate.phase()) {
      case ProbeGate::Phase::Ready:
        if (before < 1000) ++before;
        break;
      case ProbeGate::Phase::Sampling:
        signal.Add(data, bits, hz, channels, count);
        break;
      case ProbeGate::Phase::Closed:
        if (after < 1000) ++after;
        break;
    }
  }
};
}  // namespace livekit_client_plugin
