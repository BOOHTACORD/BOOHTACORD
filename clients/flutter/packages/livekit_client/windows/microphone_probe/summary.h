#pragma once
#include "gate.h"

namespace livekit_client_plugin {
inline EncodableValue ProbeSummary(const GatedMeter& meter) {
  const Meter& signal = meter.signal;
  const int fixture = signal.tones.Dominant(signal.blocks);
  return EncodableValue(EncodableMap{
      {EncodableValue("fixture_hz"), EncodableValue(fixture)},
      {EncodableValue("before"), EncodableValue(meter.before)},
      {EncodableValue("after"), EncodableValue(meter.after)},
      {EncodableValue("rate"), EncodableValue(signal.rate)},
      {EncodableValue("blocks"), EncodableValue(signal.blocks)},
      {EncodableValue("nonzero"), EncodableValue(signal.audible)},
      {EncodableValue("invalid"), EncodableValue(signal.invalid)},
      {EncodableValue("excess"), EncodableValue(signal.excess)},
      {EncodableValue("rms"), EncodableValue(signal.Rms())}});
}
}  // namespace livekit_client_plugin
