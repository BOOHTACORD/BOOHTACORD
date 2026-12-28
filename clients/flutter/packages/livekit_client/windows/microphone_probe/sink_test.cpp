#include <array>
#include <chrono>
#include <cmath>
#include <cstdio>
#include <thread>
#include "libwebrtc.h"
#include "sink.h"

namespace {
using namespace libwebrtc;
using namespace livekit_client_plugin;

struct Fixture {
  scoped_refptr<RTCAudioSource> source;
  scoped_refptr<RTCAudioTrack> track;

  bool Init(RTCPeerConnectionFactory& factory, const char* id) {
    source = factory.CreateAudioSource(id, RTCAudioSource::kCustom);
    if (!source || source->GetSourceType() != RTCAudioSource::kCustom) return false;
    track = factory.CreateAudioTrack(source, id);
    return track.get() != nullptr;
  }
  void Send(int hz) {
    std::array<int16_t, 480> wave{};
    for (int i = 0; i < 480; ++i)
      wave[i] = static_cast<int16_t>(6000 * std::sin(i * hz * 6.283185307179586 / 48000));
    source->CaptureFrame(wave.data(), 16, 48000, 1, 480);
  }
};

bool Window(Fixture& local, Fixture& a, Fixture& b, int during, int later) {
  ProbeGate gate(1);
  ProbeSink input(local.track, "local", gate, false);
  ProbeSink low(a.track, "a", gate, true);
  ProbeSink high(b.track, "b", gate, true);
  gate.Open(1);
  for (int i = 0; i < 20; ++i) {
    local.Send(during);
    a.Send(440);
    b.Send(660);
  }
  std::this_thread::sleep_for(std::chrono::milliseconds(25));
  local.Send(later);
  gate.Close(1);
  ProbeCoverage shared;
  shared.slots.set();
  input.Finish(shared);
  low.Finish(shared);
  high.Finish(shared);
  return shared.slots.any();
}
}  // namespace

int CheckProbeSinks(libwebrtc::RTCPeerConnectionFactory& factory) {
  Fixture local, a, b, next;
  if (!local.Init(factory, "local") || !a.Init(factory, "a") || !b.Init(factory, "b") ||
      !next.Init(factory, "a")) return 31;
  if (!Window(local, a, b, 300, 0) || !Window(local, a, b, 0, 0)) return 32;
  if (Window(local, a, b, 0, 300)) {
    std::puts("FAIL: local signal outside both remote tones counted as simultaneous");
    return 33;
  }
  ProbeGate oldGate(2), newGate(3);
  ProbeSink old(a.track, "a", oldGate, true);
  if (!oldGate.Open(2)) return 34;
  a.Send(440);
  if (!old.Current(a.track.get()) || old.Current(next.track.get()) ||
      old.Current(a.track.get()) || !oldGate.Close(2)) return 35;
  ProbeCoverage shared;
  shared.slots.set();
  const auto& retired = old.Finish(shared);
  ProbeSink fresh(next.track, "a", newGate, true);
  if (!fresh.Current(next.track.get()) || newGate.Open(2) || !newGate.Open(3)) return 36;
  for (int i = 0; i < 8; ++i) {
    a.Send(440);
    next.Send(660);
  }
  newGate.Close(3);
  shared.slots.set();
  const auto& current = fresh.Finish(shared);
  if (retired.signal.blocks != 1 || retired.after || current.signal.blocks != 8 ||
      current.signal.tones.Dominant(8) != 660 || shared.slots.none()) return 37;
  std::puts("ProbeSink overlap and same-ID replacement OK: retired=1 new=8");
  return 0;
}
