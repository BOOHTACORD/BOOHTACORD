#include "processor.h"
#include <algorithm>
#include <cassert>
#include <cmath>
#include <cstdio>

static void CheckZeroGainHistory() {
  boohta::MicrophoneControls controls;
  controls.Initialize(48000, 1);
  float audio[480];
  auto peak = [&](float level) {
    std::fill_n(audio, 480, level);
    controls.Process(audio, 480, 480);
    float value = 0;
    for (float sample : audio) value = std::max(value, std::fabs(sample));
    return value;
  };
  for (int mutedBlocks : {3, 1, 0}) {
    controls.Configure(-50, 0, true, false, true);
    for (int i = 0; i < mutedBlocks; ++i) assert(peak(12000) == 0);
    controls.Configure(-50, 100, true, false, true);
    const float a = peak(0), b = peak(0), c = peak(0);
    std::fprintf(stderr, "muted=%d peaks=%.0f %.0f %.0f\n", mutedBlocks, a, b, c);
    assert(a == 0 && b == 0 && c == 0);
    assert(peak(6000) == 0);
    assert(peak(6000) == 0);
    assert(std::fabs(peak(6000) - 6000) < .1);
  }
  // With AGC active a stored manual value of zero is not a mute.
  controls.Configure(-50, 0, true, true, true);
  peak(9000);
  peak(9000);
  assert(std::fabs(peak(9000) - 9000) < .1);
  controls.Configure(-50, 0, true, false, true);
  assert(peak(12000) == 0);
  controls.Configure(-50, 0, true, true, true);
  assert(peak(0) == 0 && peak(0) == 0);
}

int main() {
  CheckZeroGainHistory();
  boohta::MicrophoneControls p;
  p.Initialize(48000, 1);
  float pcm[480];
  auto block = [&](float level) { std::fill_n(pcm, 480, level); p.Process(pcm, 480, 480); };
  p.Configure(-50, 100, false, false, true);
  block(100); assert(std::fabs(pcm[479] - 100) < .01);
  p.Configure(-50, 200, false, false, true);
  block(1000); block(1000); assert(std::fabs(pcm[479] - 2000) < .01);
  block(25000); assert(p.clipping()); assert(pcm[479] <= 32767);
  p.Configure(-50, 200, false, true, true);
  block(1000); block(1000); assert(std::fabs(pcm[479] - 1000) < .01);
  p.Configure(-50, 200, false, false, true);
  block(1000); block(1000); assert(std::fabs(pcm[479] - 2000) < .01);
  p.Configure(-50, 0, false, false, true);
  block(1000); assert(pcm[479] == 0);
  p.Configure(-50, 100, false, false, true);
  block(1000);
  assert(pcm[0] > 0 && pcm[0] < 3 && std::fabs(pcm[479] - 1000) < .1);
  p.Configure(-50, 100, true, false, true);
#if defined(_WIN32)
  p.Reset(); block(30); block(30); block(2000);
  assert(pcm[0] > 0 && pcm[0] < 1); assert(std::fabs(pcm[479] - 30) < .1);
  for (int i = 0; i < 19; ++i) block(30);
  block(30); assert(pcm[0] > 0 && pcm[479] < pcm[0]);
  for (int i = 0; i < 5; ++i) block(30);
  block(30); assert(pcm[479] == 0);
  p.Reset(); block(0); block(30); block(2000); block(2000);
  for (float sample : pcm) assert(std::fabs(sample - 30) < .1);
#else
  p.Reset(); block(30); block(30); block(2000);
  assert(std::fabs(pcm[0] - 30) < .1);
  for (int i = 0; i < 20; ++i) block(30);
  assert(pcm[0] == 0);
#endif
  p.Reset(); block(1); assert(pcm[479] == 0);
  block(2000); block(2000); block(2000); assert(pcm[0] > 0);
  block(10); assert(pcm[479] > 0);
  for (int i = 0; i < 25; ++i) block(1);
  assert(pcm[479] == 0);
  p.Configure(-20, 100, false, false, true);
  block(1); assert(pcm[479] > 0);
  p.Initialize(48000, 2); block(1000);
  assert(!p.supported() && pcm[479] == 0);
  return 0;
}
