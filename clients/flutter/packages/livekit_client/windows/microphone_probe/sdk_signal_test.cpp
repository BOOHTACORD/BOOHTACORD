#include <array>
#include <cstdio>
#include "libwebrtc.h"
#include "gate.h"
#include "processor.h"
#include "source_identity.h"

int CheckFixtureSignals(libwebrtc::RTCPeerConnectionFactory& factory);
int CheckProbeSinks(libwebrtc::RTCPeerConnectionFactory& factory);

namespace {
using namespace libwebrtc;
using namespace livekit_client_plugin;

// These are local kCustom tracks. No device, peer, Room or network publication.
struct Channel final : AudioTrackSink {
  scoped_refptr<RTCAudioSource> source;
  scoped_refptr<RTCAudioTrack> track;
  GatedMeter meter;
  std::array<int, 3> audible{};
  const ProbeGate* gate = nullptr;

  bool Attach(RTCPeerConnectionFactory& factory, const char* name, const ProbeGate& window) {
    source = factory.CreateAudioSource(name, RTCAudioSource::kCustom);
    if (!source || source->GetSourceType() != RTCAudioSource::kCustom) return false;
    track = factory.CreateAudioTrack(source, name);
    if (!track) return false;
    gate = &window;
    track->AddSink(this);
    return true;
  }
  void OnData(const void* data, int bits, int hz, size_t channels, size_t count) override {
    meter.Push(*gate, data, bits, hz, channels, count);
    const int blocks = meter.signal.blocks;
    if (blocks && blocks <= 30 && blocks % 10 == 0) audible[blocks / 10 - 1] = meter.signal.audible;
  }
  void Feed(int amplitude, boohta::MicrophoneControls* controls = nullptr) {
    std::array<float, 480> wave;
    std::array<int16_t, 480> block;
    for (int i = 0; i < 480; ++i) wave[i] = float(i % 48 < 24 ? amplitude : -amplitude);
    if (controls) controls->Process(wave.data(), 480, 480);
    for (int i = 0; i < 480; ++i) block[i] = int16_t(wave[i]);
    source->CaptureFrame(block.data(), 16, 48000, 1, 480);
  }
  void Detach() {
    if (gate) track->RemoveSink(this);
    gate = nullptr;
  }
  ~Channel() override { Detach(); }
};

int Exercise(RTCPeerConnectionFactory& factory) {
  ProbeGate window(42);
  Channel local, first, second;
  if (!local.Attach(factory, "local", window) || !first.Attach(factory, "a", window) ||
      !second.Attach(factory, "b", window)) return 3;
  boohta::MicrophoneControls controls;
  controls.Initialize(48000, 1);
  auto feed = [&] {
    local.Feed(3000, &controls);
    first.Feed(1100);
    second.Feed(700);
  };
  controls.Configure(-50, 100, false, false, true);
  feed();
  if (!window.Open(42)) return 4;
  for (int gain : {100, 0, 100}) {
    controls.Configure(-50, float(gain), false, false, true);
    for (int i = 0; i < 10; ++i) feed();
  }
  if (!window.Close(42)) return 5;
  feed();
  for (Channel* channel : {&local, &first, &second}) {
    channel->Detach();
    channel->Feed(500);
    const auto& m = channel->meter;
    std::printf("before=%d blocks=%d nonzero=%d after=%d rms=%.2f\n",
                m.before, m.signal.blocks, m.signal.audible, m.after, m.signal.Rms());
    if (m.before != 1 || m.after != 1 || m.signal.blocks != 30 ||
        m.signal.invalid || m.signal.excess) return 6;
  }
  if (local.audible != std::array<int, 3>{10, 10, 20}) return 8;
  if (!controls.applied() || local.meter.signal.audible != 20 ||
      first.meter.signal.Rms() != 1100 || second.meter.signal.Rms() != 700) return 7;
  // A reused WebRTC ID cannot make a replacement track part of the old probe.
  SourceIdentity identity;
  if (!identity.Check(local.track.get(), local.track.get())) return 9;
  ProbeGate next(43);
  Channel replacement;
  if (!replacement.Attach(factory, "local", next) ||
      replacement.track->id().std_string() != local.track->id().std_string()) return 10;
  if (identity.Check(local.track.get(), replacement.track.get()) ||
      identity.Check(local.track.get(), local.track.get())) return 11;
  SourceIdentity fresh;
  if (!fresh.Check(replacement.track.get(), replacement.track.get())) return 12;
  if (!replacement.track->set_enabled(false) ||
      fresh.Check(replacement.track.get(), replacement.track.get())) return 13;
  return 0;
}
}  // namespace

int main() {
  using libwebrtc::LibWebRTC;
  if (!LibWebRTC::Initialize()) return 1;
  int result = 2;
  {
    auto factory = LibWebRTC::CreateRTCPeerConnectionFactory();
    if (factory && factory->Initialize()) {
      result = Exercise(*factory.get());
      if (!result) result = CheckFixtureSignals(*factory.get());
      if (!result) result = CheckProbeSinks(*factory.get());
      factory->Terminate();
    }
  }
  LibWebRTC::Terminate();
  return result;
}
