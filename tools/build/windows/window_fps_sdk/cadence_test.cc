#include "windows_window_capture_cadence.h"
#include <cassert>

using boohtacord::window_capture::FramePeriodMicros;
using boohtacord::window_capture::RemainingDelayMicros;

int main() {
  assert(FramePeriodMicros(0) == 0);
  assert(FramePeriodMicros(15) == 66667);
  assert(FramePeriodMicros(30) == 33334);
  assert(FramePeriodMicros(60) == 16667);
  assert(FramePeriodMicros(120) == 16667);
  const auto period = FramePeriodMicros(60);
  assert(RemainingDelayMicros(period, 3000) == 13667);
  assert(RemainingDelayMicros(period, 16000) == 667);
  assert(RemainingDelayMicros(period, 16667) == 0);
  assert(RemainingDelayMicros(period, 80000) == 0);
  assert(RemainingDelayMicros(period, -10) == period);
  // A slow frame does not leave a backlog of overdue capture tasks.
  assert(RemainingDelayMicros(period, 2000) == 14667);
}
