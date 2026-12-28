import 'package:boohtacord_desktop/src/screens/workspace_ui/members_panel/component.dart';
import 'package:boohtacord_desktop/src/screens/workspace_ui/voice_navigation_member_row/component.dart';
import 'package:boohtacord_desktop/src/screens/workspace_ui/voice_participant_card/component.dart';
import 'package:boohtacord_desktop/src/theme.dart';
import 'package:flutter/material.dart';
import 'package:boohtacord_desktop/src/screens/workspace_ui/voice_participant_room/component.dart';
import 'package:flutter/gestures.dart';
import 'package:flutter/services.dart';
import 'package:flutter_test/flutter_test.dart';

import '../uiux_2026/capture_support.dart';
import 'fixture.dart';

void main() {
  for (final entry in ['tree', 'card', 'members', 'viewer']) {
    testWidgets('same actions via mouse, touch and keyboard in $entry', (
      t,
    ) async {
      await loadUiuxVisualCaptureFonts();
      final api = TestApi();
      final state = TestState(api);
      addTearDown(state.dispose);
      state.members.add(await api.memberProfile(id));
      final root = GlobalKey();
      final row = switch (entry) {
        'tree' => WorkspaceVoiceNavigationMemberRow(
          state: state,
          name: 'Борис',
          accountId: id,
          muted: false,
          speaking: false,
          screenSharing: false,
        ),
        'card' => WorkspaceVoiceParticipantCard(
          state: state,
          memberAccountId: id,
          avatarUrl: null,
          name: 'Борис',
          muted: false,
          speaking: false,
          volume: 75,
          onVolumeChanged: (_) {},
        ),
        'viewer' => WorkspaceVoiceParticipantRoom(
          state: state,
          room: null,
          participants: [state.peer!],
          screens: [state.peer!],
          compact: true,
          onScreenSelected: (_) {},
        ),
        _ => WorkspaceMembersPanel(state: state),
      };
      await t.pumpWidget(
        RepaintBoundary(
          key: root,
          child: MaterialApp(
            debugShowCheckedModeBanner: false,
            theme: guildTheme().copyWith(platform: TargetPlatform.windows),
            home: Scaffold(
              body: Align(
                alignment: Alignment.bottomRight,
                child: SizedBox(width: 264, child: row),
              ),
            ),
          ),
        ),
      );
      await t.pumpAndSettle();
      final more = find.byKey(const ValueKey('member-actions:$id'));
      expect(more, findsOneWidget);
      for (final path in ['touch', 'keyboard', 'mouse']) {
        switch (path) {
          case 'touch':
            await t.tap(more);
          case 'keyboard':
            await t.sendKeyDownEvent(LogicalKeyboardKey.shiftLeft);
            await t.sendKeyEvent(LogicalKeyboardKey.f10);
            await t.sendKeyUpEvent(LogicalKeyboardKey.shiftLeft);
          case 'mouse':
            await t.tap(
              find.text('Борис').first,
              buttons: kSecondaryMouseButton,
              kind: PointerDeviceKind.mouse,
            );
        }
        await t.pumpAndSettle();
        for (final label in [
          'Открыть профиль',
          'Сообщение',
          'Громкость · 75%',
          'Приглушить для меня',
          'Сбросить 100%',
          'Отключить от голоса',
        ]) {
          expect(find.text(label), findsOneWidget, reason: '$entry $path');
        }
        expect(find.byType(Slider), findsOneWidget);
        if (path == 'mouse') {
          await captureUiuxBoundary(
            t,
            find.byKey(root),
            fileName: 'actions-$entry.png',
            pixelRatio: 1,
          );
        }
        await t.sendKeyEvent(LogicalKeyboardKey.escape);
        await t.pumpAndSettle();
        expect(find.text('Открыть профиль'), findsNothing);
      }
      expect(api.kicks, isEmpty);
    });
  }
}
