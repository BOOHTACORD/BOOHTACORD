import 'package:boohtacord_desktop/src/screens/workspace_ui/direct_conversation/component.dart';
import 'package:boohtacord_desktop/src/services/composer_draft_memory.dart';
import 'package:boohtacord_desktop/src/theme.dart';
import 'package:flutter/material.dart';
import 'package:flutter_test/flutter_test.dart';

import 'fake_api.dart';
import 'member_fixture.dart';

void main() {
  test('only the latest DM request can navigate', () async {
    final api = MemberApi();
    final state = setup(api);
    addTearDown(state.dispose);
    final first = state.createDirectConversation(a);
    final second = state.createDirectConversation(b);
    api.opens[a.id]!.complete('a');
    await first;
    expect(state.selectedDirectMessage, isNull);
    expect(api.loads, 0);
    api.opens[b.id]!.complete('b');
    await second;
    expect(state.selectedDirectMessage?.id, 'b');
  });

  test('reject a DM with a different peer', () async {
    final api = MemberApi();
    final state = setup(api);
    addTearDown(state.dispose);
    final open = state.createDirectConversation(b);
    api.opens[b.id]!.complete('a');
    await open;
    expect(state.selectedDirectMessage, isNull);
    expect(state.error, isNotNull);
  });

  testWidgets('failed refresh preserves DM history and draft', (tester) async {
    final api = MemberApi()..failList = true;
    final state = setup(api);
    addTearDown(state.dispose);
    addTearDown(ComposerDraftMemory.clear);
    await state.openDirectConversation(conversationA);
    await tester.pumpWidget(
      MaterialApp(
        theme: guildTheme(),
        home: Scaffold(
          body: AnimatedBuilder(
            animation: state,
            builder: (_, _) => WorkspaceDirectConversation(
              state: state,
              conversation: state.selectedDirectMessage!,
            ),
          ),
        ),
      ),
    );
    await tester.pumpAndSettle();
    final composer = tester
        .state<WorkspaceDirectConversationState>(
          find.byType(WorkspaceDirectConversation),
        )
        .workspaceController;
    final field = find.byWidgetPredicate(
      (w) => w is EditableText && w.controller == composer,
    );
    await tester.enterText(field, 'unsent fixture');
    final open = state.createDirectConversation(b);
    api.opens[b.id]!.complete('b');
    await open;
    await tester.pumpAndSettle();
    expect(state.selectedDirectMessage?.id, 'a');
    expect(state.directMessageHistory.single.id, 'new');
    expect(
      tester.widget<EditableText>(field).controller.text,
      'unsent fixture',
    );
    expect(state.error, isNotNull);
    await tester.pumpWidget(const SizedBox.shrink());
  });
}
