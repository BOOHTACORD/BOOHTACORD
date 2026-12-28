#pragma once
#include "sink.h"
#include "summary.h"

namespace livekit_client_plugin {
class MicrophoneProbe {
 public:
  bool Handles(const std::string& method) const {
    return method == "qaBeginMicProbe" || method == "qaFinishMicProbe" ||
           method == "qaOpenMicProbe" || method == "qaCloseMicProbe";
  }

  void Handle(flutter_webrtc_plugin::FlutterWebRTC* rtc,
              const flutter::MethodCall<flutter::EncodableValue>& call, MethodResult& result) {
    const auto* args = call.arguments();
    if (!args || !TypeIs<EncodableMap>(*args) || !rtc)
      return result.Error("INVALID_ARGUMENT", "Probe arguments and WebRTC required");
    auto params = GetValue<EncodableMap>(*args);
    const auto& method = call.method_name();
    if (method == "qaBeginMicProbe") return Start(rtc, params, result);
    if (method == "qaFinishMicProbe") return Finish(rtc, params, result);
    return Switch(rtc, params, method == "qaOpenMicProbe", result);
  }

 private:
  void Start(flutter_webrtc_plugin::FlutterWebRTC* rtc,
             const EncodableMap& args, MethodResult& result) {
    if (sinks_[0]) return result.Error("BUSY", "Probe already active");
    std::array<ProbeTrack, 3> tracks;
    const char* keys[] = {"local", "first", "second"};
    for (size_t i = 0; i < tracks.size(); ++i) {
      auto id = findString(args, keys[i]);
      if (id.empty()) return result.Error("MISSING", "Three microphones required");
      auto track = rtc->MediaTrackForId(id);
      if (!track || track->kind().std_string() != "audio" ||
          track->state() != libwebrtc::RTCMediaTrack::kLive || !track->enabled())
        return result.Error("INACTIVE", "Live enabled audio required");
      for (size_t k = 0; k < i; ++k)
        if (tracks[k].get() == track.get())
          return result.Error("DUPLICATE", "Distinct tracks required");
      tracks[i] = track;
    }
    gate_ = std::make_unique<ProbeGate>(++generation_);
    for (size_t i = 0; i < tracks.size(); ++i)
      sinks_[i] = std::make_unique<ProbeSink>(tracks[i], findString(args, keys[i]), *gate_, i != 0);
    result.Success(EncodableValue(generation_));
  }

  void Switch(flutter_webrtc_plugin::FlutterWebRTC* rtc, const EncodableMap& args,
              bool enable, MethodResult& result) {
    const auto generation = findInt(args, "generation");
    if (!gate_ || generation != generation_)
      return result.Error("STALE", "No matching probe");
    if (!enable) {
      gate_->Close(generation);
    } else {
      for (const auto& sink : sinks_) {
        if (!sink->Current(rtc->MediaTrackForId(sink->id()).get())) {
          gate_->Close(generation);
          return result.Error("REPLACED", "Source changed before or during measurement");
        }
      }
      if (!gate_->Open(generation))
        return result.Error("CLOSED", "Measurement already closed");
    }
    result.Success(EncodableValue(true));
  }

  void Finish(flutter_webrtc_plugin::FlutterWebRTC* rtc, const EncodableMap& args,
              MethodResult& result) {
    if (!sinks_[0] || findInt(args, "generation") != generation_)
      return result.Error("STALE", "No matching probe");
    gate_->Close(generation_);
    bool valid = true;
    ProbeCoverage shared;
    shared.slots.set();
    EncodableList summary;
    for (auto& sink : sinks_) {
      valid = valid && sink->Current(rtc->MediaTrackForId(sink->id()).get());
      summary.push_back(ProbeSummary(sink->Finish(shared)));
      sink.reset();
    }
    gate_.reset();
    if (!valid) return result.Error("REPLACED", "Source changed during measurement");
    if (shared.slots.none())
      return result.Error("NO_OVERLAP", "No shared 10 ms callback interval");
    result.Success(EncodableValue(summary));
  }

 private:
  std::unique_ptr<ProbeGate> gate_;
  std::array<std::unique_ptr<ProbeSink>, 3> sinks_;
  int generation_ = 0;
};
}  // namespace livekit_client_plugin
