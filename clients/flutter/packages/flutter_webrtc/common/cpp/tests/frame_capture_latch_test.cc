#include "screen_capture/frame_capture_latch.h"

#include <atomic>
#include <cassert>
#include <chrono>
#include <memory>
#include <thread>

using flutter_webrtc_plugin::FrameCaptureLatch;
using namespace std::chrono_literals;

namespace {
struct Frame {
  int value;
  std::shared_ptr<std::atomic<int>> copies;

  std::shared_ptr<Frame> Copy() {
    ++*copies;
    return std::make_shared<Frame>(*this);
  }
};
using FramePtr = std::shared_ptr<Frame>;
}

int main() {
  auto copies = std::make_shared<std::atomic<int>>(0);
  FrameCaptureLatch<FramePtr> latch;
  assert(!latch.WaitFor(10ms));
  latch.Offer(nullptr);
  assert(!latch.WaitFor(10ms));

  std::thread producer([&] {
    latch.Offer(std::make_shared<Frame>(Frame{1, copies}));
    latch.Offer(std::make_shared<Frame>(Frame{2, copies}));
  });
  const auto frame = latch.WaitFor(2s);
  producer.join();
  assert(frame && frame->value == 1 && *copies == 1);
  assert(latch.WaitFor(0ms) == frame);

  FrameCaptureLatch<FramePtr> ready;
  ready.Offer(std::make_shared<Frame>(Frame{3, copies}));
  assert(ready.WaitFor(0ms)->value == 3);
}
