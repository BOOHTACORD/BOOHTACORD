import 'package:boohtacord_desktop/src/core/session/scope.dart';
import 'package:boohtacord_desktop/src/features/telemetry/action_scope/session.dart';
import 'package:boohtacord_desktop/src/services/audio_preferences.dart';
import 'package:boohtacord_desktop/src/services/client_telemetry.dart';
import 'package:boohtacord_desktop/src/services/native_noise_suppression.dart';
import 'package:dartastic_opentelemetry/dartastic_opentelemetry.dart';
import 'package:dartastic_opentelemetry/proto/opentelemetry_proto_dart.dart'
    as proto;
import 'package:flutter/foundation.dart';
import 'package:flutter_test/flutter_test.dart';

void main() {
  testWidgets('native processor state exports coarse RNNoise outcomes', (
    tester,
  ) async {
    debugDefaultTargetPlatformOverride = TargetPlatform.android;
    final session = TelemetrySession(
      SessionScope().capture,
      () => 'https://synthetic.invalid',
    );
    session.bind('1' * 32, '1');
    ClientTelemetry.session = session;
    final bodies = <Uint8List>[];
    await tester.runAsync(
      () => ClientTelemetry.initialize((body) async => bodies.add(body)),
    );
    final noise = NativeNoiseSuppression(
      invoke: (method, arguments) async => {
        'supported': true,
        'effectiveEngine': 'rnnoise',
        'processedFrames': 100,
        'fallbackFrames': 1,
        'rnnoiseModelId': 'private-model',
      },
    );
    expect(
      await noise.prepare(NoiseSuppressionMode.rnnoise),
      NoiseSuppressionMode.rnnoise,
    );
    await noise.useFallback('private-reason');
    noise.dispose();
    await tester.runAsync(OTel.shutdown);
    final spans = bodies
        .expand(
          (b) => proto.ExportTraceServiceRequest.fromBuffer(b).resourceSpans,
        )
        .expand((r) => r.scopeSpans)
        .expand((s) => s.spans)
        .where((s) => s.name == 'voice.audio.sample');
    final fields = spans
        .map((s) => {for (final a in s.attributes) a.key: a.value.stringValue})
        .toList();
    expect(
      fields.map((f) => f['noise.status']),
      containsAll(['active', 'fallback']),
    );
    expect(fields.map((f) => f['noise.reason']), contains('other'));
    expect(fields.toString(), isNot(contains('private')));
    ClientTelemetry.enabled = false;
    ClientTelemetry.session = null;
    debugDefaultTargetPlatformOverride = null;
  });
}
