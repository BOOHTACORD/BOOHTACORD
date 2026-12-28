#include <array>
#include <cmath>
#include <cstdio>
#include "libwebrtc.h"
#include "gate.h"

namespace {
using namespace libwebrtc;
using namespace livekit_client_plugin;

struct FixtureChannel final : AudioTrackSink {
  GatedMeter meter;
  ProbeGate gate{1};
  scoped_refptr<RTCAudioSource> source;
  scoped_refptr<RTCAudioTrack> track;

  void OnData(const void* data, int bits, int hz, size_t channels, size_t samples) override {
    meter.Push(gate, data, bits, hz, channels, samples);
  }

  bool Receive(RTCPeerConnectionFactory& factory, int hz, int extra, int expected, bool remote) {
    source = factory.CreateAudioSource("fixture", RTCAudioSource::kCustom);
    if (!source || source->GetSourceType() != RTCAudioSource::kCustom) return false;
    track = factory.CreateAudioTrack(source, "fixture");
    if (!track) return false;
    meter.signal.tones.remote = remote;
    track->AddSink(this);
    std::array<int16_t, 480> wave{};
    for (int block = 0; block < 202; ++block) {
      if (block == 1) gate.Open(1);
      if (block == 201) gate.Close(1);
      for (int i = 0; i < 480; ++i) {
        const double t = (block * 480 + i) * 6.283185307179586 / 48000;
        wave[i] = static_cast<int16_t>(6000 * (std::sin(hz * t) + std::sin(extra * t)));
      }
      source->CaptureFrame(wave.data(), 16, 48000, 1, 480);
    }
    track->RemoveSink(this);
    const int measured = meter.signal.tones.Dominant(meter.signal.blocks);
    std::printf("synthetic Hz=%d+%d remote=%d measured=%d blocks=%d\n",
                hz, extra, remote ? 1 : 0, measured, meter.signal.blocks);
    return meter.before == 1 && meter.after == 1 && meter.signal.blocks == 200 &&
           !meter.signal.invalid && !meter.signal.excess && measured == expected;
  }
};
}  // namespace

int CheckFixtureSignals(libwebrtc::RTCPeerConnectionFactory& factory) {
  if (!FixtureChannel{}.Receive(factory, 440, 0, 440, true)) return 21;
  if (!FixtureChannel{}.Receive(factory, 660, 0, 660, true)) return 22;
  if (!FixtureChannel{}.Receive(factory, 440, 660, 0, true)) return 23;
  if (!FixtureChannel{}.Receive(factory, 0, 0, 0, true)) return 24;
  if (!FixtureChannel{}.Receive(factory, 440, 0, 0, false)) return 25;
  if (!FixtureChannel{}.Receive(factory, 1000, 0, 0, true)) return 26;
  for (int hz : {440, 660}) {
    Meter meter;
    meter.tones.remote = true;
    std::array<int16_t, 160> wave{};
    for (int i = 0; i < 160; ++i)
      wave[i] = static_cast<int16_t>(1200 * std::sin(hz * i * 6.283185307179586 / 16000));
    meter.Add(wave.data(), 16, 16000, 1, 160);
    if (meter.tones.Dominant(meter.blocks) != hz) return 27;
    wave.fill(0);
    meter.Add(wave.data(), 16, 16000, 1, 160);
    if (meter.tones.Dominant(meter.blocks) != 0) return 28;
  }
  return 0;
}
