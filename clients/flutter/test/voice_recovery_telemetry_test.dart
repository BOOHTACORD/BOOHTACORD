import 'package:boohtacord_desktop/src/features/voice/recovery_telemetry/state.dart';
import 'package:flutter_test/flutter_test.dart';

void main() {
  test(
    'reports retries and a duration over fifteen minutes without identifiers',
    () {
      var now = 100;
      final records = <Map<String, Object>>[];
      final telemetry = VoiceRecoveryTelemetry(
        report: records.add,
        clock: () => now,
      );
      telemetry.start();
      telemetry.attempt();
      telemetry.retry('network', delayMs: 800);
      now += 901000;
      telemetry.attempt();
      telemetry.finish('success', 'none');
      telemetry.finish('cancel', 'user');
      expect(records, [
        {
          'event': 'start',
          'reason': 'none',
          'attempt': 0,
          'duration_ms': 0,
          'delay_ms': 0,
        },
        {
          'event': 'retry',
          'reason': 'network',
          'attempt': 1,
          'duration_ms': 0,
          'delay_ms': 800,
        },
        {
          'event': 'success',
          'reason': 'none',
          'attempt': 2,
          'duration_ms': 901000,
          'delay_ms': 0,
        },
      ]);
    },
  );

  test(
    'reporting failures cannot break recovery and cancellation is final',
    () {
      final events = <String>[];
      final telemetry = VoiceRecoveryTelemetry(
        clock: () => 0,
        report: (record) {
          events.add(record['event'] as String);
          throw StateError('telemetry offline');
        },
      );
      telemetry.start();
      telemetry.attempt();
      telemetry.finish('cancel', 'user');
      telemetry.retry('network');
      telemetry.start();
      telemetry.finish('terminal', 'access');
      expect(events, ['start', 'cancel', 'start', 'terminal']);
    },
  );
}
