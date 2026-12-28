#include "meter.h"
#include "gate.h"
#include <array>
#include <cmath>
#include <thread>

int main() {
  using namespace livekit_client_plugin;
  std::array<int16_t, 480> frame{};
  Meter local, first, second;
  local.Add(frame.data(), 16, 16000, 1, 160);
  if (local.blocks != 1 || local.Rms() != 0 || local.audible != 0) return 1;
  frame.fill(-3000);
  local.Add(frame.data(), 16, 16000, 1, 160);
  first.Add(frame.data(), 16, 48000, 1, 480);
  frame.fill(700);
  second.Add(frame.data(), 16, 48000, 1, 480);
  if (std::abs(local.Rms() - 3000 / std::sqrt(2.0)) > 0.001 ||
      first.Rms() != 3000 || second.Rms() != 700 || local.audible != 1) return 2;
  for (int i = 0; i < 1000; ++i) first.Add(frame.data(), 16, 48000, 1, 480);
  if (first.blocks != 1000 || first.excess != 1) return 3;
  second.Add(nullptr, 16, 48000, 1, 480);
  second.Add(frame.data(), 32, 48000, 1, 480);
  second.Add(frame.data(), 16, 48000, 2, 480);
  second.Add(frame.data(), 16, 48000, 1, 160);
  second.Add(frame.data(), 16, 16000, 1, 160);
  if (second.invalid != 5 || second.blocks != 1 || second.Rms() != 700) return 4;
  ProbeGate gate(7);
  GatedMeter meters[3];
  auto feed = [&] {
    for (auto& meter : meters)
      meter.Push(gate, frame.data(), 16, 48000, 1, 480);
  };
  feed();
  if (gate.Open(6) || gate.Close(6) || !gate.Open(7)) return 5;
  feed();
  if (gate.Close(6) || !gate.Close(7) || gate.Open(7)) return 6;
  feed();
  for (const auto& meter : meters)
    if (meter.before != 1 || meter.after != 1 || meter.signal.blocks != 1 ||
        meter.signal.audible != 1 || meter.signal.Rms() != 700) return 7;
  ProbeGate next(8);
  if (next.Open(7) || !next.Close(8) || next.Open(8)) return 8;
  ProbeGate concurrent(9);
  if (!concurrent.Open(9) || !concurrent.Open(9)) return 9;
  std::atomic<bool> entered{false}, finished{false};
  std::thread callback([&] {
    concurrent.Sample([&]() noexcept {
      entered.store(true);
      while (concurrent.phase() != ProbeGate::Phase::Closed) std::this_thread::yield();
      finished.store(true);
    });
  });
  while (!entered.load()) std::this_thread::yield();
  const bool drained = concurrent.Close(9) && finished.load();
  callback.join();
  bool late = false;
  concurrent.Sample([&]() noexcept { late = true; });
  if (!drained || late) return 10;
  // Three valid counts alone must not qualify non-overlapping callbacks.
  ProbeCoverage a, b, c;
  a.Mark(0);
  b.Mark(10);
  c.Mark(20);
  if ((a.slots & b.slots & c.slots).any()) return 11;
  a.Mark(10000);
  b.Mark(10000);
  c.Mark(10000);
  if ((a.slots & b.slots & c.slots).any()) return 12;
  a.Mark(10);
  c.Mark(19);
  if ((a.slots & b.slots & c.slots).count() != 1) return 13;
  return 0;
}
