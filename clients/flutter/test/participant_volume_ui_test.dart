import 'package:flutter/material.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:boohtacord_desktop/src/widgets/participant_volume/slider.dart';
import 'package:boohtacord_desktop/src/widgets/participant_volume/reset.dart';

import 'package:boohtacord_desktop/src/app_state.dart';
import 'package:boohtacord_desktop/src/screens/workspace_ui/voice_participant_card/component.dart';
import 'package:boohtacord_desktop/src/services/api_client.dart';
import 'package:flutter/services.dart';

void main() {
  testWidgets(
    'Tab separates profile and volume, Escape restores the volume button',
    (tester) async {
      final state = AppState(ApiClient());
      addTearDown(state.dispose);
      state.voice.voiceVolumeWarning = 'Настройки недоступны';
      var level = 100;
      const id = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa';
      final profile = find.byKey(const ValueKey('member-profile-trigger:$id'));
      final menu = find.byTooltip('Настройки громкости Борис');
      await tester.pumpWidget(
        MaterialApp(
          home: Scaffold(
            body: SizedBox(
              width: 228,
              child: WorkspaceVoiceParticipantCard(
                state: state,
                name: 'Борис',
                memberAccountId: id,
                avatarUrl: null,
                muted: false,
                speaking: true,
                watchingScreen: true,
                volume: level,
                onVolumeChanged: (v) => level = v,
              ),
            ),
          ),
        ),
      );
      Future<void> key(LogicalKeyboardKey key) async {
        await tester.sendKeyEvent(key);
        await tester.pumpAndSettle();
      }

      await key(LogicalKeyboardKey.tab);
      expect(Focus.of(tester.element(find.text('Борис'))).hasFocus, isTrue);
      expect(find.descendant(of: profile, matching: menu), findsNothing);
      await key(LogicalKeyboardKey.tab);
      await key(LogicalKeyboardKey.enter);
      expect(find.byType(Slider), findsOneWidget);
      expect(
        find.byKey(const ValueKey('member-profile-popover')),
        findsNothing,
      );
      await key(LogicalKeyboardKey.arrowRight);
      expect(level, greaterThan(100));
      expect(find.text('Настройки недоступны'), findsOneWidget);
      expect(find.text('Борис'), findsOneWidget);
      await key(LogicalKeyboardKey.escape);
      expect(find.byType(Slider), findsNothing);
      await key(LogicalKeyboardKey.space);
      expect(find.byType(Slider), findsOneWidget);
      await key(LogicalKeyboardKey.escape);
      await tester.sendKeyDownEvent(LogicalKeyboardKey.shiftLeft);
      await key(LogicalKeyboardKey.tab);
      await tester.sendKeyUpEvent(LogicalKeyboardKey.shiftLeft);
      expect(Focus.of(tester.element(find.text('Борис'))).hasFocus, isTrue);
      expect(tester.takeException(), isNull);
    },
  );
  testWidgets(
    'names the participant, exposes percentage and flushes interaction end',
    (tester) async {
      final semantics = tester.ensureSemantics();
      var level = 100, flushed = 0;
      await tester.pumpWidget(
        MaterialApp(
          home: Scaffold(
            body: ParticipantVolumeSlider(
              name: 'Alice',
              volume: 100,
              onChanged: (value) => level = value,
              onChangeEnd: () => flushed++,
            ),
          ),
        ),
      );
      final slider = tester.widget<Slider>(find.byType(Slider));
      expect(slider.min, 0);
      expect(slider.max, 200);
      expect(slider.semanticFormatterCallback!(175), '175 процентов');
      expect(
        find.bySemanticsLabel('Громкость участника Alice'),
        findsOneWidget,
      );
      slider.onChanged!(175);
      await tester.pump();
      expect(level, 175);
      expect(find.text('Громкость · 175%'), findsOneWidget);
      tester.widget<Slider>(find.byType(Slider)).onChangeEnd!(175);
      expect(flushed, 1);
      semantics.dispose();
    },
  );
  testWidgets(
    'reset is explicit and unavailable storage warning is nonblocking',
    (tester) async {
      var resets = 0;
      await tester.pumpWidget(
        MaterialApp(
          home: Scaffold(
            body: AudioVolumeReset(
              reset: () async {
                resets++;
              },
              warning: 'Настройки недоступны',
            ),
          ),
        ),
      );
      await tester.tap(find.text('Сбросить настройки аудио'));
      await tester.pump();
      expect(resets, 1);
      expect(find.text('Настройки недоступны'), findsOneWidget);
    },
  );
}
