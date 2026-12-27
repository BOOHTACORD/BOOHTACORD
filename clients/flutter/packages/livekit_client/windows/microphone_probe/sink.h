#pragma once
#include <array>
#include <chrono>
#include <memory>
#include <string>
#include "gate.h"

namespace livekit_client_plugin {
using ProbeTrack = libwebrtc::scoped_refptr<libwebrtc::RTCMediaTrack>;

// QA-only. No event channel, device opening, buffering or publication changes.
class ProbeSink final : public libwebrtc::AudioTrackSink {
 public:
  ProbeSink(ProbeTrack track, const std::string& id, const ProbeGate& gate)
      : track_(track), id_(id), gate_(gate) {
    audio()->AddSink(this);
  }
  ~ProbeSink() override { Detach(); }

  void OnData(const void* data, int bits, int hz, size_t channels, size_t count) override {
    if (Clock::now() < deadline_) meter_.Push(gate_, data, bits, hz, channels, count);
  }

  bool Current(flutter_webrtc_plugin::FlutterWebRTC* rtc) const {
    const auto current = rtc->MediaTrackForId(id_);
    return current && current.get() == track_.get() && current->enabled() &&
           current->state() == libwebrtc::RTCMediaTrack::kLive;
  }

  EncodableValue Finish() {
    Detach();
    const Meter& signal = meter_.signal;
    return EncodableValue(EncodableMap{
        {EncodableValue("before"), EncodableValue(meter_.before)},
        {EncodableValue("after"), EncodableValue(meter_.after)},
        {EncodableValue("rate"), EncodableValue(signal.rate)},
        {EncodableValue("blocks"), EncodableValue(signal.blocks)},
        {EncodableValue("nonzero"), EncodableValue(signal.audible)},
        {EncodableValue("invalid"), EncodableValue(signal.invalid)},
        {EncodableValue("excess"), EncodableValue(signal.excess)},
        {EncodableValue("rms"), EncodableValue(signal.Rms())}});
  }

 private:
  using Clock = std::chrono::steady_clock;
  libwebrtc::RTCAudioTrack* audio() const {
    return static_cast<libwebrtc::RTCAudioTrack*>(track_.get());
  }
  void Detach() {
    if (attached_) audio()->RemoveSink(this);
    attached_ = false;
  }
  ProbeTrack track_;
  const Clock::time_point deadline_ = Clock::now() + std::chrono::seconds(10);
  const std::string id_;
  const ProbeGate& gate_;
  GatedMeter meter_;
  bool attached_ = true;
};

}  // namespace livekit_client_plugin
