#ifndef FLUTTER_WEBRTC_FRAME_CAPTURE_LATCH_H_
#define FLUTTER_WEBRTC_FRAME_CAPTURE_LATCH_H_

#include <chrono>
#include <condition_variable>
#include <mutex>

namespace flutter_webrtc_plugin {

// A one-shot capture owns a copied first frame. The producer may reuse its
// input buffer as soon as the renderer callback returns.
template <typename FramePtr>
class FrameCaptureLatch {
 public:
  void Offer(const FramePtr& frame) {
    if (!frame.get()) return;
    {
      std::lock_guard<std::mutex> lock(mutex_);
      if (frame_.get()) return;
      frame_ = frame->Copy();
    }
    ready_.notify_one();
  }

  FramePtr WaitFor(std::chrono::milliseconds timeout) {
    std::unique_lock<std::mutex> lock(mutex_);
    if (!ready_.wait_for(lock, timeout, [this] { return frame_.get() != nullptr; })) {
      return FramePtr{};
    }
    return frame_;
  }

 private:
  std::mutex mutex_;
  std::condition_variable ready_;
  FramePtr frame_;
};

}  // namespace flutter_webrtc_plugin
#endif  // FLUTTER_WEBRTC_FRAME_CAPTURE_LATCH_H_
