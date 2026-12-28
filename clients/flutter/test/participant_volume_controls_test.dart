import 'dart:async';

import 'package:boohtacord_desktop/src/app_state.dart';
import 'package:boohtacord_desktop/src/screens/workspace_ui/voice_participant_card/component.dart';
import 'package:boohtacord_desktop/src/services/api_client.dart';
import 'package:boohtacord_desktop/src/services/voice_volume_preferences.dart';
import 'package:boohtacord_desktop/src/theme.dart';
import 'package:flutter/material.dart';
import 'package:flutter/services.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:shared_preferences/shared_preferences.dart';

import 'uiux_2026/capture_support.dart';

void main() {
  testWidgets('personal voice controls restore a muted level at large text', (
    t,
  ) async {
    await loadUiuxVisualCaptureFonts();
    SharedPreferences.setMockInitialValues({});
    final prefs = await VoiceVolumePreferences.open(
      'owner',
      origin: 'https://guild.example',
    );
    final state = AppState(ApiClient());
    state.voice.voiceVolumePreferences = prefs;
    addTearDown(state.dispose);
    final root = GlobalKey();
    final changes = <int>[];
    void change(int v) {
      changes.add(v);
      unawaited(prefs.setParticipant('peer', v));
      state.session.changed();
    }

    change(135);
    await prefs.flush();
    t.view.devicePixelRatio = 1;
    t.view.physicalSize = const Size(1008, 768);
    addTearDown(t.view.reset);
    await t.pumpWidget(
      RepaintBoundary(
        key: root,
        child: MaterialApp(
          debugShowCheckedModeBanner: false,
          theme: guildTheme().copyWith(platform: TargetPlatform.windows),
          home: MediaQuery(
            data: MediaQueryData(
              size: const Size(1008, 768),
              textScaler: TextScaler.linear(2),
            ),
            child: Scaffold(
              body: Center(
                child: SizedBox(
                  width: 264,
                  child: ListenableBuilder(
                    listenable: state,
                    builder: (_, _) => WorkspaceVoiceParticipantCard(
                      state: state,
                      name: 'Борис',
                      memberAccountId: 'peer',
                      avatarUrl: null,
                      muted: false,
                      speaking: false,
                      volume: prefs.participant('peer'),
                      onVolumeChanged: change,
                    ),
                  ),
                ),
              ),
            ),
          ),
        ),
      ),
    );
    Future<void> capture(String label) => captureUiuxBoundary(
      t,
      find.byKey(root),
      fileName: 'volume-$label.png',
      pixelRatio: 1,
    );
    Future<void> tap(String label) async {
      final action = find.text(label);
      await t.ensureVisible(action);
      await t.pumpAndSettle();
      await t.tap(action.hitTestable());
      await t.pumpAndSettle();
    }

    await t.tap(find.byTooltip('Настройки громкости Борис'));
    await t.pumpAndSettle();
    await capture('initial');
    final bounds = t.getRect(find.byType(Slider));
    await tap('Приглушить для меня');
    expect(prefs.participant('peer'), 0);
    await capture('muted');
    expect(t.getRect(find.byType(Slider)), bounds);
    await tap('Вернуть звук');
    expect(prefs.participant('peer'), 135);
    await capture('restored');
    await tap('Сбросить 100%');
    expect(changes, [135, 0, 135, 100]);
    state.voice.voiceVolumeWarning = 'Изменения действуют до выхода.';
    state.session.changed();
    await t.pumpAndSettle();
    expect(find.text(state.voiceVolumeWarning!), findsOneWidget);
    await t.ensureVisible(find.text(state.voiceVolumeWarning!));
    await t.pumpAndSettle();
    await capture('warning');
    await t.sendKeyEvent(LogicalKeyboardKey.escape);
    await t.pumpAndSettle();
    expect(find.byType(Slider), findsNothing);
    expect(t.takeException(), isNull);
  });
}
