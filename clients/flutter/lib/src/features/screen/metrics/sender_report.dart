import 'counter_window.dart';
import 'models.dart';

class ScreenShareSenderReport {
  const ScreenShareSenderReport({
    required this.platform,
    required this.state,
    this.frameWidth,
    this.frameHeight,
    this.encodedFps,
    this.bitrateKbps,
    this.roundTripTimeMs,
    this.capturedFps,
    this.captureWidth,
    this.captureHeight,
    this.sentFps,
    this.statsWindowMs,
  });
  final String platform, state;
  final int? captureWidth, captureHeight, statsWindowMs;
  final double? capturedFps, sentFps;
  final int? frameWidth, frameHeight;
  final double? encodedFps, bitrateKbps, roundTripTimeMs;

  Map<String, Object> toJson() => {
    'platform': platform,
    'direction': 'sender',
    'state': state,
    'frame_width': ?frameWidth,
    'frame_height': ?frameHeight,
    'encoded_fps': ?encodedFps,
    'bitrate_kbps': ?bitrateKbps,
    'rtt_ms': ?roundTripTimeMs,
  };
}

ScreenShareSenderReport buildScreenShareSenderReport({
  required ScreenShareSenderSnapshot? previous,
  required ScreenShareSenderSnapshot? current,
  String platform = 'android_native',
  ScreenSenderLayerMetrics? measured,
  double? capturedFps,
  int? captureWidth,
  int? captureHeight,
}) {
  if (current == null) {
    return ScreenShareSenderReport(
      platform: platform,
      state: 'waiting_first_frame',
    );
  }
  final elapsed = previous == null
      ? null
      : current.timestampMs - previous.timestampMs;
  final fps = measured == null
      ? screenMetricRate(
          previous?.framesSent,
          current.framesSent,
          elapsed,
          1000,
          240,
        )
      : screenMetricBounded(measured.encodedFramesPerSecond, 240);
  final bitrate = screenMetricRate(
    previous?.bytesSent,
    current.bytesSent,
    elapsed,
    8,
    100000,
  );
  final rtt = screenMetricBounded(
    current.roundTripTimeSeconds == null
        ? null
        : current.roundTripTimeSeconds! * 1000,
    60000,
  );
  final encodedFps = fps == null ? null : screenMetricRound(fps);
  final bitrateKbps = bitrate == null ? null : screenMetricRound(bitrate);
  final roundTripTimeMs = rtt == null ? null : screenMetricRound(rtt);
  return ScreenShareSenderReport(
    platform: platform,
    state: encodedFps == null && bitrateKbps == null
        ? 'waiting_first_frame'
        : encodedFps == 0
        ? 'stalled'
        : 'playing',
    frameWidth: current.frameWidth,
    frameHeight: current.frameHeight,
    encodedFps: encodedFps,
    capturedFps: capturedFps,
    captureWidth: capturedFps == null ? null : captureWidth,
    captureHeight: capturedFps == null ? null : captureHeight,
    statsWindowMs: measured?.windowMs?.round(),
    sentFps: screenMetricBounded(measured?.sentFramesPerSecond, 240),
    bitrateKbps: bitrateKbps,
    roundTripTimeMs: roundTripTimeMs,
  );
}
