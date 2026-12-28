import 'dart:async';
import 'dart:io';

import 'package:boohtacord_desktop/src/features/voice/background_playback/session.dart';
import 'package:boohtacord_desktop/src/features/voice/lifecycle/controller.dart';
import 'package:boohtacord_desktop/src/services/client_telemetry.dart';
import 'package:dartastic_opentelemetry/dartastic_opentelemetry.dart';
import 'package:flutter/services.dart';
import 'package:flutter_test/flutter_test.dart';

import '../../telemetry/runtime_relay.dart';

import '../../../support/voice_attempt_fixture.dart';
import '../../../voice_scope/fakes.dart';
import 'runtime_readback.dart';
import 'terminal_spans.dart';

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
      await bindTestRelay(harness.api.transport.session, relay);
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
    final spans = checkedPlaybackSpans(exports);
    if (runtime) {
      await tester.runAsync(() => verifyStoredPlayback(spans, binding, env));
    }
    await harness.dispose();
  });
}
