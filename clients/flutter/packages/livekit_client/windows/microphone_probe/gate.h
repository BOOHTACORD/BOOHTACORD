#pragma once
#include <atomic>
#include <thread>
#include <bitset>
#include <chrono>
#include "meter.h"

namespace livekit_client_plugin {
// One short measurement window per generation. Close is terminal even when
// the controller cancels before the first Open reaches the platform thread.
class ProbeGate {
 public:
  using Clock = std::chrono::steady_clock;
  int64_t ElapsedMs() const {
    return std::chrono::duration_cast<std::chrono::milliseconds>(Clock::now() - start_).count();
  }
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
    // Controller thread only. No new reader can pass the second check.
    phase_.store(Phase::Closed);
    while (readers_.load() != 0) std::this_thread::yield();
    return true;
  }
  // Audio threads never wait. Hold admission for one bounded block only.
  template <class Read>
  Phase Sample(Read read) const noexcept {
    static_assert(noexcept(read()));
    const auto initial = phase_.load();
    if (initial != Phase::Sampling) return initial;
    readers_.fetch_add(1);
    const auto admitted = phase_.load();
    if (admitted == Phase::Sampling) read();
    readers_.fetch_sub(1);
    return admitted;
  }

  Phase phase() const { return phase_.load(); }

 private:
  const Clock::time_point start_ = Clock::now();
  const int generation_;
  mutable std::atomic<int> readers_{0};
  static_assert(std::atomic<int>::is_always_lock_free);
  std::atomic<Phase> phase_{Phase::Ready};
  static_assert(std::atomic<Phase>::is_always_lock_free);
};

// Callback arrival coverage only. No PCM or per-user data leaves the probe.
struct ProbeCoverage {
  std::bitset<1000> slots;
  void Mark(int64_t ms) noexcept {
    if (ms >= 0 && ms < 10000) slots[static_cast<size_t>(ms / 10)] = true;
  }
};

// One writer per track, read only after RemoveSink. Count callbacks outside
// the window without accessing their samples.
struct GatedMeter {
  Meter signal;
  int before = 0, after = 0;

  void Push(const ProbeGate& gate, const void* data, int bits, int hz,
            size_t channels, size_t count) {
    const auto phase = gate.Sample([&]() noexcept {
      signal.Add(data, bits, hz, channels, count);
    });
    switch (phase) {
      case ProbeGate::Phase::Ready:
        if (before < 1000) ++before;
        break;
      case ProbeGate::Phase::Sampling:
        break;
      case ProbeGate::Phase::Closed:
        if (after < 1000) ++after;
        break;
    }
  }
};
}  // namespace livekit_client_plugin
