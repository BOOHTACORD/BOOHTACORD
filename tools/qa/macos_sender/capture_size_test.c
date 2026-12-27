// cc -std=c11 tools/qa/macos_sender/capture_size_test.c -lm -o /tmp/capture_size_test
#include <stdio.h>
#include "../../../clients/flutter/packages/flutter_webrtc/macos/flutter_webrtc/Sources/flutter_webrtc/FlutterScreenCaptureSize.h"

static int check(double w, double h, int maxLong, int maxShort, int width, int height) {
  FlutterScreenSize actual = FlutterScreenCaptureSize(w, h, maxLong, maxShort);
  if (actual.width == width && actual.height == height) return 0;
  fprintf(stderr, "%.0f x %.0f: expected %d x %d, received %.0f x %.0f\n",
          w, h, width, height, actual.width, actual.height);
  return 1;
}

int main(void) {
  // Resize while the original 16:9 encoder scale is still in effect.
  return check(3840, 2160, 1920, 1080, 1920, 1080) |
         check(2048, 1536, 1920, 1080, 1440, 1080) |
         check(1536, 2048, 1920, 1080, 1080, 1440) |
         check(1440, 1440, 1280, 720, 720, 720) |
         check(3840, 1080, 1920, 1080, 1920, 540) |
         check(801, 601, 1920, 1080, 800, 600) |
         check(2048, 1536, 1920, 0, 1920, 1440) |
         check(1280, 720, 0, 0, 1280, 720) |
         check(NAN, 720, 1920, 1080, 0, 0);
}
