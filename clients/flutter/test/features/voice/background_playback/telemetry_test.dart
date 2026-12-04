import 'dart:typed_data';

import 'package:boohtacord_desktop/src/features/voice/background_playback/session.dart';
import 'package:boohtacord_desktop/src/features/voice/lifecycle/controller.dart';
import 'package:boohtacord_desktop/src/services/client_telemetry.dart';
import 'package:dartastic_opentelemetry/dartastic_opentelemetry.dart';
import 'package:dartastic_opentelemetry/proto/opentelemetry_proto_dart.dart'
    as proto;
import 'package:flutter_test/flutter_test.dart';

import '../../../support/voice_attempt_fixture.dart';
import '../../../voice_scope/fakes.dart';

void main() {
  testWidgets('background playback denial exports a bounded failed outcome', (
    tester,
  ) async {
    var allowed = false;
    final playback = VoicePlaybackForegroundSession(
      android: true,
      invoke: (_) async => allowed,
    );
    final harness = VoiceHarness(playbackForeground: playback);
    final session = harness.api.transport.session.telemetry;
    session.bind('11111111111111111111111111111111', '1');
    ClientTelemetry.session = session;
    final exports = <Uint8List>[];
    await tester.runAsync(
      () => ClientTelemetry.initialize((body) async => exports.add(body)),
    );
    harness.owner.voiceAttemptFixture.room = harness.room;
    harness.owner.voiceAttemptFixture.voicePhase = VoicePhase.listener;
    expect(await harness.owner.syncVoicePlaybackForeground(), isFalse);
    expect(harness.owner.voicePlaybackBackgroundUnavailable, isTrue);
    allowed = true;
    expect(await harness.owner.syncVoicePlaybackForeground(), isTrue);
    harness.owner.backgroundPlaybackStopped();
    harness.owner.backgroundPlaybackStopped();
    await tester.runAsync(OTel.shutdown);
    final spans = exports
        .expand(
          (b) => proto.ExportTraceServiceRequest.fromBuffer(b).resourceSpans,
        )
        .expand((r) => r.scopeSpans)
        .expand((s) => s.spans)
        .where(
          (span) =>
              span.name == 'voice.background' &&
              span.attributes.any(
                (a) =>
                    a.key == 'app.flow.record' &&
                    a.value.stringValue == 'terminal',
              ),
        );
    String field(proto.Span span, String key) =>
        span.attributes.singleWhere((a) => a.key == key).value.stringValue;
    expect(spans, hasLength(3));
    expect(spans.map((span) => field(span, 'app.flow.outcome')), [
      'failed',
      'success',
      'failed',
    ]);
    expect(spans.map((span) => field(span, 'app.flow.reason')), [
      'dependency',
      'none',
      'dependency',
    ]);
    expect(spans.map((span) => field(span, 'app.flow.stage')), [
      'request',
      'ready',
      'stop',
    ]);
    await harness.dispose();
  });
}
