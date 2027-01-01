import 'package:boohtacord_desktop/src/app_state.dart';
import 'package:boohtacord_desktop/src/models.dart';
import 'package:boohtacord_desktop/src/screens/workspace_ui/voice_dock/component.dart';
import 'package:boohtacord_desktop/src/screens/workspace_ui/error_banner/component.dart';
import 'package:boohtacord_desktop/src/services/api_client.dart';
import 'package:boohtacord_desktop/src/theme.dart';
import 'package:flutter/material.dart';
import 'package:flutter/services.dart';
import 'package:flutter_background/flutter_background.dart';
import 'package:flutter_test/flutter_test.dart';

import '../support/voice_attempt_fixture.dart';
import '../uiux_2026/capture_support.dart';

void main() {
  setUpAll(loadUiuxVisualCaptureFonts);
  testWidgets('Android dock retries only the unconfirmed shutdown', (
    tester,
  ) async {
    tester.view.devicePixelRatio = 1;
    tester.view.physicalSize = const Size(390, 350);
    addTearDown(tester.view.reset);
    const channel = MethodChannel('flutter_background');
    final messenger = tester.binding.defaultBinaryMessenger;
    var attempts = 0;
    messenger.setMockMethodCallHandler(channel, (call) async {
      if (call.method != 'disableBackgroundExecution') return true;
      return ++attempts > 1;
    });
    addTearDown(() => messenger.setMockMethodCallHandler(channel, null));
    await FlutterBackground.initialize();
    await FlutterBackground.enableBackgroundExecution();
    final state = AppState(ApiClient());
    addTearDown(state.dispose);
    state.voiceAttemptFixture.voicePhase = VoicePhase.connected;
    state.voiceAttemptFixture.voiceChannel = const GuildChannel(
      id: 'voice-1',
      name: 'Комната',
      kind: ChannelKind.voice,
      admissionClosed: false,
    );
    state.screenSharePhase = ScreenSharePhase.sharing;
    await state.stopScreenShare();
    final key = GlobalKey();
    await tester.pumpWidget(
      RepaintBoundary(
        key: key,
        child: MaterialApp(
          debugShowCheckedModeBanner: false,
          theme: guildTheme(),
          home: Scaffold(
            body: ListenableBuilder(
              listenable: state,
              builder: (_, _) => Column(
                children: [
                  if (state.screenShareError != null)
                    WorkspaceErrorBanner(message: state.screenShareError!),
                  WorkspaceVoiceDock(state: state, compact: true),
                ],
              ),
            ),
          ),
        ),
      ),
    );
    await tester.pumpAndSettle();
    expect(find.textContaining('службы'), findsOneWidget);
    final retry = find.byTooltip('Повторить остановку демонстрации');
    expect(retry, findsOneWidget);
    await captureUiuxBoundary(
      tester,
      find.byKey(key),
      fileName: 'android-stop-retry.png',
      pixelRatio: 1,
    );
    await tester.tap(retry);
    await tester.pumpAndSettle();
    expect(attempts, 2);
    expect(state.screenSharePhase, ScreenSharePhase.idle);
    expect(find.textContaining('службы'), findsNothing);
    expect(find.byTooltip('Начать демонстрацию экрана'), findsOneWidget);
    await tester.pumpWidget(const SizedBox.shrink());
  }, variant: TargetPlatformVariant.only(TargetPlatform.android));
}
