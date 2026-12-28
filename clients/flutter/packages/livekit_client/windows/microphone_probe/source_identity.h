#pragma once
#include "rtc_media_track.h"

namespace livekit_client_plugin {
// One instance per attached sink. All checks run on the platform thread.
// A later return of the original object must not validate a discarded window.
class SourceIdentity {
 public:
  bool Check(const libwebrtc::RTCMediaTrack* attached, const libwebrtc::RTCMediaTrack* current) {
    valid_ = valid_ && current && current == attached && current->enabled() &&
             current->state() == libwebrtc::RTCMediaTrack::kLive;
    return valid_;
  }

 private:
  bool valid_ = true;
};
}  // namespace livekit_client_plugin
