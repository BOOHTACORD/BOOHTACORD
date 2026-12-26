import 'package:boohtacord_desktop/src/app_state.dart';
import 'package:boohtacord_desktop/src/models.dart';
import 'package:boohtacord_desktop/src/screens/workspace_screen.dart';
import 'package:boohtacord_desktop/src/services/api_client.dart';
import 'package:boohtacord_desktop/src/theme.dart';
import 'package:flutter/material.dart';
import 'package:flutter_test/flutter_test.dart';

import 'support/voice_attempt_fixture.dart';

void main() {
  testWidgets(
    'desktop conversation keeps chat, dock and manual collapse across resize',
    (t) async {
      t.view.devicePixelRatio = 1;
      addTearDown(t.view.reset);
      const channel = GuildChannel(
        id: 'text',
        name: 'Общий',
        kind: ChannelKind.text,
        admissionClosed: false,
      );
      const room = GuildChannel(
        id: 'voice',
        name: 'Комната',
        kind: ChannelKind.voice,
        admissionClosed: false,
      );
      final state = AppState(ApiClient())
        ..phase = AppPhase.ready
        ..user = const SessionUser(accountId: 'a', role: 'MEMBER')
        ..topology = const ChannelTopology(
          revision: 1,
          categories: [
            ChannelCategory(
              id: 'general',
              name: 'General',
              channels: [channel, room],
            ),
          ],
        )
        ..selectedChannel = channel;
      addTearDown(state.dispose);
      state.voiceAttemptFixture.voiceChannel = room;
      state.voiceAttemptFixture.voicePhase = VoicePhase.connected;
      Finder key(String k) => find.byKey(ValueKey(k));
      final pane = key('near-voice-pane'), trigger = key('near-voice-trigger');
      Future<void> size(double width, [double scale = 1]) async {
        t.view.physicalSize = Size(width, 760);
        await t.pumpWidget(
          MaterialApp(
            theme: guildTheme().copyWith(platform: TargetPlatform.windows),
            builder: (context, child) => MediaQuery(
              data: MediaQuery.of(context)
                  .copyWith(textScaler: TextScaler.linear(scale)),
              child: child!,
            ),
            home: AnimatedBuilder(
              animation: state,
              builder: (_, _) => WorkspaceScreen(state: state),
            ),
          ),
        );
        await t.pumpAndSettle();
        expect(t.takeException(), isNull);
        expect(key('voice-dock'), findsOneWidget);
        expect(state.voiceChannel, room);
        expect(state.selectedChannel, channel);
      }

      await size(1440);
      expect(pane, findsOneWidget);
      final field = find.byType(EditableText).last;
      await t.enterText(field, 'Черновик');
      final controller = t.widget<EditableText>(field).controller;
      controller.selection = const TextSelection.collapsed(offset: 3);
      for (final scale in [1.0, 1.5, 2.0]) {
        for (final width in [800.0, 1008.0, 1024.0, 1280.0, 1440.0, 1920.0]) {
          await size(width, scale);
          expect(pane.evaluate().length + trigger.evaluate().length, 1);
          expect(t.widget<EditableText>(field).controller, same(controller));
          expect(controller.selection.baseOffset, 3);
          expect(controller.text, 'Черновик');
        }
      }
      await size(1008);
      expect(pane, findsOneWidget);
      final expand = t.widget<IconButton>(
        find.byWidgetPredicate(
          (w) => w is IconButton && w.tooltip == 'Развернуть разговор',
        ),
      );
      expand.focusNode!.requestFocus();
      await t.pump();
      await size(800);
      expect(t.widget<TextButton>(trigger).focusNode!.hasFocus, isTrue);
      await size(1008);
      await t.tap(find.byTooltip('Свернуть разговор'));
      await t.pumpAndSettle();
      await size(800);
      await size(1440);
      expect(trigger, findsOneWidget);
      await t.tap(trigger);
      await t.pumpAndSettle();
      expect(pane, findsOneWidget);
      await t.tap(find.byTooltip('Развернуть разговор'));
      await t.pumpAndSettle();
      expect(key('near-voice-full'), findsOneWidget);
      await t.tap(find.byTooltip('Вернуться в чат'));
      await t.pumpAndSettle();
      expect(controller.text, 'Черновик');
      expect(pane, findsOneWidget);
      await size(800);
      await t.tap(trigger);
      await t.pumpAndSettle();
      expect(key('near-voice-full'), findsOneWidget);
      await t.pumpWidget(const SizedBox.shrink());
    },
  );
}
