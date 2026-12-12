import 'package:dartastic_opentelemetry/dartastic_opentelemetry.dart';
import 'package:flutter/foundation.dart';

import 'audio_preferences.dart';
import 'client_telemetry.dart';
import 'native_noise_suppression_state.dart';

typedef NoiseTelemetryEmitter = void Function(Map<String, String> fields);

class NativeNoiseTelemetry {
  NativeNoiseTelemetry({
    int Function()? now,
    bool Function()? enabled,
    NoiseTelemetryEmitter? emit,
  }) : _now = now ?? _monotonicClock(),
       _enabled = enabled ?? _isEnabled,
       _emit = emit ?? _send;
  final int Function() _now;
  final bool Function() _enabled;
  final NoiseTelemetryEmitter _emit;
  final Map<String, int> _last = {};
  static const _reasons = {
    'unsupported',
    'sample-rate',
    'asset-load',
    'init-timeout',
    'processor-error',
    'overload',
    'release-disabled',
  };

  static int Function() _monotonicClock() {
    final clock = Stopwatch()..start();
    return () => clock.elapsedMilliseconds;
  }

  static bool _isEnabled() =>
      !kIsWeb &&
      ClientTelemetry.enabled &&
      {
        TargetPlatform.android,
        TargetPlatform.iOS,
        TargetPlatform.windows,
        TargetPlatform.macOS,
      }.contains(defaultTargetPlatform);

  static void _send(Map<String, String> fields) {
    final span = OTel.tracer().startSpan(
      'voice.audio.sample',
      kind: SpanKind.client,
    );
    fields.forEach(span.setStringAttribute);
    span.end();
  }

  void observe(
    NativeNoiseSuppressionState state,
    NoiseSuppressionMode selected,
  ) {
    if (selected != NoiseSuppressionMode.rnnoise &&
        state.requestedMode != NoiseSuppressionMode.rnnoise) {
      return;
    }
    final status = switch (state.status) {
      'active' when state.effectiveMode == 'rnnoise' => 'active',
      'fallback' when state.effectiveMode == 'browser' => 'fallback',
      'unsupported' when state.effectiveMode == 'browser' => 'fallback',
      'error'
          when state.failureReason == 'browser-recovery-failed' ||
              state.failureReason == 'auto-recovery-failed' =>
        'fallback_failed',
      'error' || 'unsupported' => 'error',
      _ => null,
    };
    if (status == null) return;
    try {
      if (!_enabled()) return;
      final time = _now(), previous = _last[status];
      if (previous != null && time - previous < 10000) return;
      _last[status] = time;
      final fields = <String, String>{
        'noise.engine': 'rnnoise',
        'noise.status': status,
      };
      if (state.failureReason case final reason? when reason.isNotEmpty) {
        fields['noise.reason'] = _reasons.contains(reason) ? reason : 'other';
      }
      if (state.processedFrames > 0) fields['noise.processed'] = 'yes';
      if (state.fallbackFrames > 0) fields['noise.fallback_frames'] = 'yes';
      _emit(fields);
    } catch (_) {
      // Telemetry must not affect audio processing.
    }
  }
}
