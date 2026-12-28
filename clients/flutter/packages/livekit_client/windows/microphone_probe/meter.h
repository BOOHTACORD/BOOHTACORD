#pragma once
#include <cmath>
#include <cstddef>
#include <cstdint>
#include "fixture_tones.h"

namespace livekit_client_plugin {
// One callback owner per source. Only read the result after RemoveSink.
// Ten seconds maximum at 10 ms/block. No sample storage or event queue.
struct Meter {
  int rate = 0, blocks = 0, audible = 0, invalid = 0, excess = 0;
  uint64_t energy = 0;
  FixtureTones tones;

  void Add(const void* data, int bits, int hz, size_t channels, size_t count) {
    if (blocks == 1000) {
      if (excess < 1000) ++excess;
      return;
    }
    if (!data || bits != 16 || channels != 1 ||
        (hz != 16000 && hz != 48000) || (rate && hz != rate) ||
        count != static_cast<size_t>(hz / 100)) {
      if (invalid < 1000) ++invalid;
      return;
    }
    const auto* samples = static_cast<const int16_t*>(data);
    uint64_t sum = 0;
    for (size_t i = 0; i < count; ++i) {
      const int sample = samples[i];
      sum += static_cast<uint64_t>(sample * sample);
    }
    if (tones.remote) tones.Observe(samples, count, hz, sum);
    rate = hz;
    energy += sum;
    if (sum) ++audible;
    ++blocks;
  }

  double Rms() const {
    return blocks ? std::sqrt(static_cast<double>(energy) / (blocks * (rate / 100))) : 0;
  }
};
}  // namespace livekit_client_plugin
