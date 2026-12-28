#pragma once
#include "libwebrtc.h"
#include <array>
#include <chrono>
#include <memory>
#include <string>
#include "gate.h"
#include "source_identity.h"

namespace livekit_client_plugin {
using ProbeTrack = libwebrtc::scoped_refptr<libwebrtc::RTCMediaTrack>;

// QA-only. No event channel, device opening, buffering or publication changes.
class ProbeSink final : public libwebrtc::AudioTrackSink {
 public:
  ProbeSink(ProbeTrack track, const std::string& id, const ProbeGate& gate, bool remote)
      : track_(track), id_(id), gate_(gate) {
    meter_.signal.tones.remote = remote;
    audio()->AddSink(this);
  }
  ~ProbeSink() override { Detach(); }

  void OnData(const void* data, int bits, int hz, size_t channels, size_t count) override {
    const auto ms = gate_.ElapsedMs();
    if (ms >= 10000) return;
    const int blocks = meter_.signal.blocks;
    const int audible = meter_.signal.audible;
    meter_.Push(gate_, data, bits, hz, channels, count);
    if (meter_.signal.blocks == blocks) return;
    const auto& tones = meter_.signal.tones;
    if (!tones.remote) {
      // A silent local block is evidence only for an all-zero gain window.
      if (meter_.signal.audible > audible) coverage_.Mark(ms);
      else alternate_.Mark(ms);
    } else if (tones.last == 440) {
      coverage_.Mark(ms);
    } else if (tones.last == 660) {
      alternate_.Mark(ms);
    }
  }

  const std::string& id() const { return id_; }
  bool Current(const libwebrtc::RTCMediaTrack* current) {
    return identity_.Check(track_.get(), current);
  }

  const GatedMeter& Finish(ProbeCoverage& shared) {
    Detach();
    const Meter& signal = meter_.signal;
    const int fixture = signal.tones.Dominant(signal.blocks);
    // Remote callbacks must carry the identified fixture in the shared slot.
    if (signal.tones.remote && !fixture) shared.slots.reset();
    const bool alternate = signal.tones.remote ? fixture == 660 : signal.audible == 0;
    shared.slots &= (alternate ? alternate_ : coverage_).slots;
    return meter_;
  }

 private:
  libwebrtc::RTCAudioTrack* audio() const {
    return static_cast<libwebrtc::RTCAudioTrack*>(track_.get());
  }
  void Detach() {
    if (attached_) audio()->RemoveSink(this);
    attached_ = false;
  }
  ProbeTrack track_;
  ProbeCoverage coverage_, alternate_;
  const std::string id_;
  const ProbeGate& gate_;
  GatedMeter meter_;
  SourceIdentity identity_;
  bool attached_ = true;
};

}  // namespace livekit_client_plugin
