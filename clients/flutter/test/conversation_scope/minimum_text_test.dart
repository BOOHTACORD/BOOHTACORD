import 'package:boohtacord_desktop/src/features/workspace/navigation/density/owner.dart';
import 'package:boohtacord_desktop/src/screens/workspace_ui/direct_conversation/component.dart';
import 'package:shared_preferences/shared_preferences.dart';
import 'package:boohtacord_desktop/src/app_state.dart';
import 'package:boohtacord_desktop/src/screens/workspace_screen.dart';
import 'package:boohtacord_desktop/src/services/composer_draft_memory.dart';
import 'package:boohtacord_desktop/src/theme.dart';
import 'package:flutter/material.dart';
import 'package:flutter/rendering.dart' show RenderParagraph;
import 'package:flutter_test/flutter_test.dart';

import '../support/voice_attempt_fixture.dart';
import 'fake_api.dart';
import 'member_fixture.dart';
import 'profile_density.dart';

void main() => registerMinimumText();

void registerMinimumText({
  Future<void> Function(WidgetTester)? sizeWindow,
  Future<void> Function(WidgetTester, String)? capture,
}) {
  testWidgets(
    'large text keeps voice controls and draft reachable at minimum width',
    (t) async {
      SharedPreferences.setMockInitialValues({});
      if (sizeWindow != null) {
        await sizeWindow(t);
      } else {
        t.view.devicePixelRatio = 1.5;
        t.view.physicalSize = const Size(1184, 1011);
        addTearDown(t.view.reset);
      }
      const room = roomForReturn;
      final state = setupDesktopRoom(MemberApi());
      addTearDown(state.dispose);
      addTearDown(ComposerDraftMemory.clear);
      state.voiceAttemptFixture.voiceChannel = room;
      state.voiceAttemptFixture.voicePhase = VoicePhase.connected;
      await state.openDirectConversation(conversationA);

      for (final (scale, density) in [
        (1.5, NavigationDensity.regular),
        (2.0, NavigationDensity.compact),
      ]) {
        await t.pumpWidget(
          MaterialApp(
            theme: guildTheme().copyWith(platform: TargetPlatform.windows),
            home: Builder(
              builder: (context) => MediaQuery(
                data: MediaQuery.of(context)
                    .copyWith(textScaler: TextScaler.linear(scale)),
                child: ListenableBuilder(
                  listenable: state,
                  builder: (_, _) => WorkspaceScreen(state: state),
                ),
              ),
            ),
          ),
        );
        await t.pumpAndSettle();
        Finder composer() {
          final input = t
              .state<WorkspaceDirectConversationState>(
                find.byType(WorkspaceDirectConversation),
              )
              .workspaceController;
          return find
              .byWidgetPredicate(
                (w) => w is EditableText && w.controller == input,
              )
              .hitTestable();
        }

        for (final label in ['Каналы', 'Личные']) {
          final tab = t.renderObject<RenderParagraph>(find.text(label));
          expect(
            tab.getMinIntrinsicHeight(tab.size.width),
            lessThanOrEqualTo(tab.size.height + 0.1),
            reason: label,
          );
        }
        await t.tap(composer());
        await t.pumpAndSettle();
        await t.enterText(composer(), 'draft $scale');
        await t.pumpAndSettle();
        await switchDensity(t, state, density, capture);
        expect(
          t.widget<EditableText>(composer()).controller.text,
          'draft $scale',
          reason: 'before opening voice',
        );
        final entry = find
            .byKey(const ValueKey('near-voice-trigger'))
            .hitTestable();
        await t.pumpAndSettle();
        await capture?.call(t, 'draft-$scale');
        await t.tap(entry);
        await t.pumpAndSettle();
        expect(
          find.byTooltip('Выйти из голосового канала').hitTestable(),
          findsOneWidget,
        );
        await capture?.call(t, 'voice-$scale');
        await t.tap(find.byTooltip('Вернуться в чат').hitTestable());
        await t.pumpAndSettle();
        expect(
          t.widget<EditableText>(composer()).controller.text,
          'draft $scale',
        );
        expect(state.voiceChannel, room);
        expect(state.selectedDirectMessage?.id, 'a');
        expect(t.takeException(), isNull);
      }
      await t.pumpWidget(const SizedBox.shrink());
    },
  );
}
