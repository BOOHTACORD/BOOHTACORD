import 'package:boohtacord_desktop/src/services/audio_preferences.dart';
import 'package:boohtacord_desktop/src/services/native_noise_suppression_state.dart';
import 'package:boohtacord_desktop/src/services/native_noise_telemetry.dart';
import 'package:flutter_test/flutter_test.dart';

void main() {
  test(
    'native RNNoise telemetry is bounded, coarse and excludes model data',
    () {
      var time = 0;
      final events = <Map<String, String>>[];
      final telemetry = NativeNoiseTelemetry(
        now: () => time,
        enabled: () => true,
        emit: (fields) => events.add(fields),
      );
      const active = NativeNoiseSuppressionState(
        requestedMode: NoiseSuppressionMode.rnnoise,
        effectiveMode: 'rnnoise',
        status: 'active',
        processedFrames: 100,
        rnnoiseModelId: 'private-model',
      );
      telemetry.observe(active, NoiseSuppressionMode.rnnoise);
      telemetry.observe(active, NoiseSuppressionMode.rnnoise);
      time = 10000;
      telemetry.observe(active, NoiseSuppressionMode.rnnoise);
      telemetry.observe(
        const NativeNoiseSuppressionState(
          requestedMode: NoiseSuppressionMode.rnnoise,
          effectiveMode: 'browser',
          status: 'fallback',
          failureReason: 'private-reason',
        ),
        NoiseSuppressionMode.rnnoise,
      );
      expect(events.length, 3);
      expect(events.first, {
        'noise.engine': 'rnnoise',
        'noise.status': 'active',
        'noise.processed': 'yes',
      });
      expect(events.last['noise.reason'], 'other');
      telemetry.observe(
        const NativeNoiseSuppressionState(
          requestedMode: NoiseSuppressionMode.rnnoise,
          status: 'error',
          failureReason: 'browser-recovery-failed',
        ),
        NoiseSuppressionMode.rnnoise,
      );
      expect(events.last['noise.status'], 'fallback_failed');
      expect(events.toString(), isNot(contains('private')));
      expect(events.first.containsKey('noise.underrun'), isFalse);
    },
  );
  test('unavailable telemetry cannot interfere with native audio state', () {
    final telemetry = NativeNoiseTelemetry(
      now: () => 0,
      enabled: () => true,
      emit: (_) => throw StateError('synthetic exporter failure'),
    );
    expect(
      () => telemetry.observe(
        const NativeNoiseSuppressionState(
          requestedMode: NoiseSuppressionMode.rnnoise,
          effectiveMode: 'rnnoise',
          status: 'active',
        ),
        NoiseSuppressionMode.rnnoise,
      ),
      returnsNormally,
    );
  });
}
