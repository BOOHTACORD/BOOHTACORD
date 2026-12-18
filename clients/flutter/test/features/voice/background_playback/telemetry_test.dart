import 'dart:async';
import 'dart:io';

import 'package:boohtacord_desktop/src/features/voice/background_playback/session.dart';
import 'package:boohtacord_desktop/src/features/voice/lifecycle/controller.dart';
import 'package:boohtacord_desktop/src/services/client_telemetry.dart';
import 'package:dartastic_opentelemetry/dartastic_opentelemetry.dart';
import 'package:dartastic_opentelemetry/proto/opentelemetry_proto_dart.dart'
    as proto;
import 'package:flutter/services.dart';
import 'package:flutter_secure_storage/flutter_secure_storage.dart';
import 'package:flutter_test/flutter_test.dart';

import '../../../support/voice_attempt_fixture.dart';
import '../../../voice_scope/fakes.dart';
import 'runtime_readback.dart';

void main() {
  testWidgets('background playback emits the bounded outcome of each stage', (
    tester,
  ) async {
    final env = Platform.environment;
    final runtime = env['TRACE_QA_NATIVE'] == '1';
    if (runtime) {
      final previous = HttpOverrides.current;
      HttpOverrides.global = null;
      addTearDown(() => HttpOverrides.global = previous);
      FlutterSecureStorage.setMockInitialValues({});
    }
    Future<bool> Function() admission = () async => false;
    Future<bool> Function() promotion = () async => true;
    final playback = VoicePlaybackForegroundSession(
      android: true,
      invoke: (method) => switch (method) {
        'canStart' => admission(),
        'start' => promotion(),
        _ => Future.value(true),
      },
    );
    final harness = VoiceHarness(playbackForeground: playback);
    final binding = runtime ? env['TRACE_QA_SESSION']! : '1' * 32;
    if (runtime) {
      final relay = playbackRuntimeUrl(env['TRACE_QA_RELAY_URL']!);
      harness.api.transport.session.baseUrl = '${relay.origin}/api/v1';
      addTearDown(harness.api.transport.raw.close);
    }
    final session = harness.api.transport.session.telemetry;
    session.bind(binding, '1');
    ClientTelemetry.session = session;
    final exports = <Uint8List>[];
    await tester.runAsync(
      () => ClientTelemetry.initialize((body) async {
        exports.add(body);
        if (runtime) await harness.api.submitClientSpans(body);
      }),
    );
    harness.owner.voiceAttemptFixture.room = harness.room;
    harness.owner.voiceAttemptFixture.voicePhase = VoicePhase.listener;
    Future<void> failedAttempt({Duration? timeout}) async {
      final result = harness.owner.syncVoicePlaybackForeground();
      if (timeout != null) {
        await tester.pump();
        await tester.pump(timeout);
      }
      expect(await result, isFalse);
      expect(harness.owner.voicePlaybackBackgroundUnavailable, isTrue);
      expect(playback.active, isFalse);
      await tester.runAsync(OTel.tracerProvider().forceFlush);
    }

    await failedAttempt(); // Activity not visible: expected policy denial.
    admission = () async => throw StateError('unclassified admission failure');
    await failedAttempt();
    admission = () => Completer<bool>().future;
    await failedAttempt(timeout: const Duration(seconds: 2));
    admission = () async => true;
    for (final code in [
      'PLAYBACK_START_REJECTED',
      'PLAYBACK_START_TIMEOUT',
      'PLAYBACK_START_FAILED',
      'PLAYBACK_START_CANCELLED',
    ]) {
      promotion = () async => throw PlatformException(code: code);
      await failedAttempt();
    }
    promotion = () async => false;
    await failedAttempt(); // Legacy/native unclassified promotion failure.
    promotion = () => Completer<bool>().future;
    await failedAttempt(timeout: const Duration(seconds: 5));
    promotion = () async => true;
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
    expect(
      spans.map(
        (span) => [
          field(span, 'app.flow.stage'),
          field(span, 'app.flow.outcome'),
          field(span, 'app.flow.reason'),
        ],
      ),
      [
        ['authorize', 'rejected', 'conflict'],
        ['authorize', 'failed', 'dependency'],
        ['authorize', 'timeout', 'deadline'],
        ['request', 'rejected', 'conflict'],
        ['request', 'timeout', 'deadline'],
        ['request', 'failed', 'dependency'],
        ['request', 'cancelled', 'generation_changed'],
        ['request', 'failed', 'dependency'],
        ['request', 'timeout', 'deadline'],
        ['ready', 'success', 'none'],
        ['stop', 'failed', 'dependency'],
      ],
    );
    if (runtime) {
      await tester.runAsync(() => verifyStoredPlayback(spans, binding, env));
    }
    await harness.dispose();
  });
}
