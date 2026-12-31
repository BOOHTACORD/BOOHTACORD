import 'package:boohtacord_desktop/src/features/screen/metrics/report_measurements.dart';
import 'package:boohtacord_desktop/src/features/screen/metrics/layers.dart';
import 'package:boohtacord_desktop/src/features/screen/metrics/livekit_layers.dart';
import 'package:flutter_test/flutter_test.dart';

import 'test_support/capture_source_stats.dart';

void main() {
  test('preserves a measured stall but never crosses a source replacement', () {
    final sampler = ScreenSenderLayerSampler();
    Map<String, Object> measure(
      int tick,
      String source,
      int sent,
      int encoded,
    ) {
      final rows = reports(tick, 100, source: source);
      rows.first.values.addAll({'framesSent': sent, 'framesEncoded': encoded});
      final layers = sampleLiveKitScreenLayers(
        sampler,
        screenSenderSourcesFromReports(rows),
        tick * 1000.0,
      );
      return senderMeasurementFields(layers.diagnostics.layers);
    }

    expect(measure(1, 'a', 10, 15), isNot(contains('sent_fps')));
    expect(measure(2, 'a', 10, 15)['sent_fps'], 0);
    expect(measure(3, 'b', 42, 48), isNot(contains('sent_fps')));
    expect(measure(4, 'b', 75, 83)['sent_fps'], 33);
  });

  test('exports capture rate only with a fresh selected sender measurement interval', () {
    const layer = ScreenSenderLayerMetrics(
      id: 'layer',
      rid: null,
      codec: 'video/VP8',
      state: 'ACTIVE',
      width: 1256,
      height: 1077,
      framesPerSecond: 15,
      sentFramesPerSecond: 12,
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
    expect(fields['sent_fps'], 12);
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
