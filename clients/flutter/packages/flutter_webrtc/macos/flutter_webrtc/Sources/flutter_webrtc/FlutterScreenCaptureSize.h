#ifndef FlutterScreenCaptureSize_h
#define FlutterScreenCaptureSize_h

#include <math.h>

typedef struct {
  double width;
  double height;
} FlutterScreenSize;

static inline FlutterScreenSize FlutterScreenCaptureSize(
    double width, double height, double maxLong, double maxShort) {
  if (!isfinite(width) || !isfinite(height) || width < 2 || height < 2) {
    return (FlutterScreenSize){0, 0};
  }
  double scale = maxLong > 0 ? fmin(1, maxLong / fmax(width, height)) : 1;
  // The initial sender scale can remain 1 when a 16:9 window becomes square.
  // Limit both axes before encoding, preserving aspect ratio and even dimensions.
  if (maxShort > 0) scale = fmin(scale, maxShort / fmin(width, height));
  return (FlutterScreenSize){
    fmax(2, 2 * floor(width * scale / 2)),
    fmax(2, 2 * floor(height * scale / 2))
  };
}

#endif
