import 'package:boohtacord_desktop/src/app_state.dart';
import 'package:boohtacord_desktop/src/screens/workspace_screen.dart';
import 'package:boohtacord_desktop/src/screens/workspace_ui/direct_conversation/component.dart';
import 'package:boohtacord_desktop/src/services/composer_draft_memory.dart';
import 'package:boohtacord_desktop/src/theme.dart';
import 'package:flutter/material.dart';
import 'package:flutter_test/flutter_test.dart';

import '../support/voice_attempt_fixture.dart';
import 'fake_api.dart';
import 'member_fixture.dart';

void main() => registerDesktopReturn();

void registerDesktopReturn({
  Future<void> Function(WidgetTester, Size)? resizeWindow,
  Future<void> Function(WidgetTester, String)? capture,
}) {
  testWidgets(
    'a late member reply cannot replace the DM after returning from settings',
    (t) async {
      const room = roomForReturn;
      final api = MemberApi();
      final state = setupDesktopRoom(api);
      addTearDown(state.dispose);
      addTearDown(ComposerDraftMemory.clear);
      Future<void> resize(Size size) async {
        if (resizeWindow != null) {
          await resizeWindow(t, size);
        } else {
          t.view.devicePixelRatio = 1;
          t.view.physicalSize = size;
        }
      }

      if (resizeWindow == null) addTearDown(t.view.reset);
      await resize(const Size(1440, 900));
      state.voiceAttemptFixture.voiceChannel = room;
      state.voiceAttemptFixture.voicePhase = VoicePhase.connected;
      await state.openDirectConversation(conversationA);
      await t.pumpWidget(
        MaterialApp(
          theme: guildTheme().copyWith(platform: TargetPlatform.windows),
          home: ListenableBuilder(
            listenable: state,
            builder: (_, _) => WorkspaceScreen(state: state),
          ),
        ),
      );
      await t.pumpAndSettle();
      TextEditingController input() => t
          .state<WorkspaceDirectConversationState>(
            find.byType(WorkspaceDirectConversation),
          )
          .workspaceController;
      final composer = input();
      await t.enterText(
        find.byWidgetPredicate(
          (w) => w is EditableText && w.controller == composer,
        ),
        'unsent fixture',
      );
      final pending = state.createDirectConversation(b);
      await t.pumpAndSettle();
      expect(api.cursor, ('a', 'new'));
      expect(state.error, isNull);
      await capture?.call(t, 'draft');
      await resize(const Size(1280, 800));
      await t.pumpAndSettle();
      expect(input().text, 'unsent fixture');
      await capture?.call(t, 'medium');
      await resize(const Size(800, 680));
      await t.pumpAndSettle();
      expect(input().text, 'unsent fixture');
      expect(find.byKey(const ValueKey('near-voice-trigger')), findsOneWidget);
      await capture?.call(t, 'compact');
      state.toggleWorkspacePanel(WorkspacePanel.profile);
      await t.pumpAndSettle();
      expect(state.workspacePanel, WorkspacePanel.profile);
      state.toggleWorkspacePanel(WorkspacePanel.none);
      await resize(const Size(1008, 768));
      await t.pumpAndSettle();
      expect(state.workspacePanel, WorkspacePanel.none);
      expect(input().text, 'unsent fixture');
      api.opens[b.id]!.complete('b');
      await pending;
      await t.pumpAndSettle();
      expect(state.selectedDirectMessage?.id, 'a');
      expect(input().text, 'unsent fixture');
      expect(state.directMessageHistory.single.id, 'new');
      expect(state.voiceChannel, room);
      expect(find.byKey(const ValueKey('near-voice-pane')), findsOneWidget);
      expect(api.loads, 0);
      expect(state.error, isNull);
      await capture?.call(t, 'returned');
      await t.pumpWidget(const SizedBox.shrink());
    },
  );
}
