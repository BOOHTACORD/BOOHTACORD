#ifdef _MSC_VER
#define _CRT_SECURE_NO_WARNINGS
#endif

#include "flutter_frame_capturer.h"
#include <stdio.h>
#include <stdlib.h>
#include <chrono>
#include <vector>
#include "svpng.hpp"

namespace flutter_webrtc_plugin {

FlutterFrameCapturer::FlutterFrameCapturer(RTCVideoTrack* track,
                                           std::string path) {
  track_ = track;
  path_ = path;
}

void FlutterFrameCapturer::OnFrame(scoped_refptr<RTCVideoFrame> frame) {
  frame_latch_.Offer(frame);
}

void FlutterFrameCapturer::CaptureFrame(
    std::unique_ptr<MethodResultProxy> result) {
  track_->AddRenderer(this);
  const auto frame = frame_latch_.WaitFor(std::chrono::seconds(2));
  // The SDK fences renderer callbacks during removal before this stack object
  // is destroyed. Neither AddRenderer nor RemoveRenderer holds the latch lock.
  track_->RemoveRenderer(this);

  if (!frame.get()) {
    result->Error("captureFrame",
                  "captureFrame() timed out waiting for a video frame");
  } else if (SaveFrame(frame)) {
    result->Success();
  } else {
    result->Error("1", "Cannot save the frame as .png file");
  }
}

bool FlutterFrameCapturer::SaveFrame(
    const scoped_refptr<RTCVideoFrame>& frame) {
  const int width = frame->width();
  const int height = frame->height();
  if (width <= 0 || height <= 0) return false;
  std::vector<uint8_t> pixels(static_cast<size_t>(width) * height * 4);
  frame->ConvertToARGB(RTCVideoFrame::Type::kABGR, pixels.data(),
                       /* unused */ -1, width, height);

  FILE* file = fopen(path_.c_str(), "wb");
  if (!file) return false;
  svpng(file, width, height, pixels.data(), 1);
  fclose(file);
  return true;
}

}  // namespace flutter_webrtc_plugin
