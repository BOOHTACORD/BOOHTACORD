import 'package:boohtacord_desktop/src/features/screen/metrics/report_measurements.dart';
import 'package:boohtacord_desktop/src/features/screen/metrics/models.dart';
import 'package:flutter_test/flutter_test.dart';

void main() {
  test('exports capture rate only with a fresh selected sender measurement interval', () {
    const layer = ScreenSenderLayerMetrics(
      id: 'layer',
      rid: null,
      codec: 'video/VP8',
      state: 'ACTIVE',
      width: 1256,
      height: 1077,
      framesPerSecond: 15,
      bitrateBps: 1000000,
      retransmittedPacketsPerSecond: null,
      packetLossPercent: null,
      nackPerSecond: null,
      pliPerSecond: null,
      firPerSecond: null,
      qualityLimitationReason: 'none',
      windowMs: 1000,
    );
    final fields = senderMeasurementFields([layer], capturedFps: 54);
    expect(fields['stats_source'], 'webrtc_interval');
    expect(fields['stats_window_ms'], 1000);
    expect(fields['captured_fps'], 54);
    expect(
      senderMeasurementFields([], capturedFps: 54),
      isNot(contains('captured_fps')),
    );
    expect(
      senderMeasurementFields([layer], capturedFps: 241),
      isNot(contains('captured_fps')),
    );
  });
}
