import 'dart:convert';
import 'dart:io';

import 'package:flutter/material.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:integration_test/integration_test.dart';
import 'package:shared_preferences/shared_preferences.dart';
import 'package:boohtacord_desktop/src/app.dart';
import 'package:boohtacord_desktop/src/app_state.dart';
import 'package:boohtacord_desktop/src/models.dart';
import 'package:boohtacord_desktop/src/services/audio_preferences.dart';

import '../issue689_support.dart';
import '../local_qa_test.dart' show QaTls;
import 'build_identity.dart';
import 'observe.dart';
import 'continuity.dart';

void main() {
  IntegrationTestWidgetsFlutterBinding.ensureInitialized();
  testWidgets('Windows microphone post-gain boundary on three live tracks', (
    tester,
  ) async {
    const origin = String.fromEnvironment('QA_API_BASE');
    const pin = String.fromEnvironment('QA_CERT_SHA256');
    const password = String.fromEnvironment('QA_PASSWORD');
    const channelId = String.fromEnvironment('QA_PAIR_CHANNEL_ID');
    const engine = String.fromEnvironment('QA_ENGINE', defaultValue: 'rnnoise');
    if (!Platform.isWindows ||
        origin != 'https://localhost:4810/api/v1' ||
        pin.length != 64 ||
        password.isEmpty ||
        channelId.isEmpty ||
        !const ['rnnoise', 'deepfilter'].contains(engine) ||
        !const bool.fromEnvironment('QA_CONTROLLED_MIC')) {
      throw StateError(
        'Owned lab, synthetic peers and controlled microphone required',
      );
    }
    final build = await tester.runAsync(probeBuild);
    expect(build, isNotNull);
    debugPrint(jsonEncode({'engine': engine, 'build': build}));
    final previous = HttpOverrides.current;
    HttpOverrides.global = QaTls(pin);
    addTearDown(() => HttpOverrides.global = previous);
    SharedPreferences.setMockInitialValues({'server_url': origin});
    final app = AppState(SocketOnlyApi());
    addTearDown(app.dispose);
    await tester.pumpWidget(BoohtacordApp(state: app));
    await tester.runAsync(app.initialize);
    await waitFor(tester, () => app.maintenanceKnown);
    final fields = find.byType(TextFormField);
    await tester.enterText(fields.at(0), 'qa_admin');
    await tester.enterText(fields.at(1), password);
    FocusManager.instance.primaryFocus?.unfocus();
    await tester.pump();
    await tester.tap(find.text('Войти').last);
    await waitFor(
      tester,
      () => app.phase == AppPhase.ready && app.realtime.connected,
    );
    await tester.runAsync(app.refreshTopology);
    final channel = app.topology!.categories
        .expand((c) => c.channels)
        .singleWhere((c) => c.id == channelId && c.kind == ChannelKind.voice);
    await tester.runAsync(
      () => app.setAudioProcessing(
        app.audioProcessing.copyWith(
          autoGainControl: false,
          noiseSuppressionMode: NoiseSuppressionMode.values.byName(engine),
        ),
      ),
    );
    try {
      await tester.runAsync(() => app.joinVoice(channel));
      await waitFor(
        tester,
        () =>
            app.voicePhase == VoicePhase.connected &&
            app.room?.remoteParticipants.length == 2 &&
            app.noiseSuppressionRuntime.effectiveMode == engine &&
            app.microphoneControlsRuntime.status == 'active',
      );
      final room = app.room!;
      final series = ProbeContinuity();
      final listener = room.createListener()..listen(series.onEvent);
      try {
        num? firstTone;
        for (final gain in [100.0, 0.0, 100.0]) {
          final rows = await tester.runAsync(
            () => observeGain(app, room, engine, gain, series),
          );
          expect(rows, isNotNull);
          expect(rows!.first['fixture_hz'], 0);
          final frequencies = rows.skip(1).map((peer) => peer['fixture_hz']);
          expect(frequencies, unorderedEquals([440, 660]));
          firstTone ??= frequencies.first;
          expect(frequencies.first, firstTone);
          debugPrint(
            jsonEncode({'engine': engine, 'gain': gain, 'meters': rows}),
          );
          expect(rows.first['nonzero'], gain == 0 ? equals(0) : greaterThan(0));
          for (final peer in rows.skip(1)) {
            expect(peer['nonzero'], greaterThan(0));
          }
        }
      } finally {
        await listener.dispose();
      }
    } finally {
      await tester.runAsync(app.leaveVoice);
    }
  });
}
