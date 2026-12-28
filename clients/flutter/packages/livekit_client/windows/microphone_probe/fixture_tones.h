#pragma once
#include <cstddef>
#include <cstdint>

namespace livekit_client_plugin {
// The two owned Web fixtures use 440 and 660 Hz. Classify only remote
// microphone blocks inside the QA gate. No PCM or spectrum is retained.
struct FixtureTones {
  bool remote = false;
  int last = 0;
  int low = 0, high = 0;

  // Called only for a valid mono Int16 block lasting 10 ms.
  void Observe(const int16_t* samples, size_t count, int rate, uint64_t energy) noexcept {
    last = 0;
    if (!remote || !energy) return;
    // Goertzel coefficients 2*cos(2*pi*f/sample_rate) for both supported rates.
    const double a = rate == 48000 ? 1.9966836332280566 : 1.9702186523095477;
    const double b = rate == 48000 ? 1.9925407529858825 : 1.9332002040338145;
    double x = 0, xx = 0, y = 0, yy = 0;
    for (size_t i = 0; i < count; ++i) {
      const double u = samples[i] + a * x - xx;
      const double v = samples[i] + b * y - yy;
      xx = x;
      x = u;
      yy = y;
      y = v;
    }
    const double p = x * x + xx * xx - a * x * xx;
    const double q = y * y + yy * yy - b * y * yy;
    // Fixture discrimination only: require >50% of block energy and
    // a 4:1 advantage over the other tone. Ambiguous blocks cast no vote.
    const double minimum = static_cast<double>(energy) * count / 4.0;
    if (p > minimum && p > 4 * q) {
      ++low;
      last = 440;
    } else if (q > minimum && q > 4 * p) {
      ++high;
      last = 660;
    }
  }

  int Dominant(int blocks) const noexcept {
    if (!remote || blocks <= 0) return 0;
    if (low > blocks / 2) return 440;
    if (high > blocks / 2) return 660;
    return 0;
  }
};
}  // namespace livekit_client_plugin
