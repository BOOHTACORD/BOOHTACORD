import 'package:boohtacord_desktop/src/app_state.dart';
import 'package:boohtacord_desktop/src/models.dart';
import 'package:boohtacord_desktop/src/theme.dart';
import 'package:boohtacord_desktop/src/services/api_client.dart';
import 'package:boohtacord_desktop/src/screens/workspace_ui/workspace_search_panel/component.dart';
import 'package:flutter/material.dart';
import 'package:flutter/services.dart';
import 'package:flutter_test/flutter_test.dart';

void main() {
  testWidgets(
    'desktop tabs keep independent inputs and explain unavailable pins',
    (t) async {
      final state = AppState(ApiClient());
      addTearDown(state.dispose);
      const channel = GuildChannel(
        id: 'text',
        name: 'Общий',
        kind: ChannelKind.text,
        admissionClosed: false,
      );
      state.selectedChannel = channel;
      state.topology = const ChannelTopology(
        revision: 1,
        categories: [
          ChannelCategory(id: 'general', name: 'General', channels: [channel]),
        ],
      );
      Future<void> mount() async {
        await t.pumpWidget(
          MaterialApp(
            theme: guildTheme().copyWith(platform: TargetPlatform.windows),
            home: Scaffold(
              body: MediaQuery(
                data: const MediaQueryData(
                  size: Size(1008, 680),
                  textScaler: TextScaler.linear(2),
                ),
                child: SizedBox(
                  width: 320,
                  child: WorkspaceWorkspaceSearchPanel(state: state),
                ),
              ),
            ),
          ),
        );
        await t.pumpAndSettle();
      }

      await mount();
      Finder tab(String mode) => find.byKey(ValueKey('search-tab-$mode'));
      final query = find.descendant(
        of: find.byKey(const ValueKey('workspace-search-query')),
        matching: find.byType(TextField),
      );
      await t.enterText(query, 'первый');
      expect(tab('messages'), findsOneWidget);
      expect(tab('pins'), findsOneWidget);
      await t.tap(tab('messages'));
      await t.pumpAndSettle();
      t.widget<TextButton>(tab('messages')).focusNode!.requestFocus();
      await t.pump();
      await t.sendKeyEvent(LogicalKeyboardKey.arrowRight);
      await t.pumpAndSettle();
      expect(
        t.widget<TextButton>(tab('navigation')).focusNode!.hasFocus,
        isTrue,
      );
      expect(find.byTooltip('Каналы и люди').hitTestable(), findsOneWidget);
      await t.sendKeyEvent(LogicalKeyboardKey.enter);
      await t.pumpAndSettle();
      final quick = find.byKey(const ValueKey('guild-quick-jump-query'));
      await t.enterText(quick, 'второй');
      Future<void> go(String mode) async {
        await t.ensureVisible(tab(mode));
        await t.pumpAndSettle();
        await t.tap(tab(mode));
        await t.pumpAndSettle();
      }

      await go('messages');
      expect(t.widget<TextField>(query).controller!.text, 'первый');
      await go('navigation');
      expect(t.widget<TextField>(quick).controller!.text, 'второй');
      await t.pumpWidget(const SizedBox.shrink());
      await mount();
      expect(t.widget<TextField>(quick).controller!.text, 'второй');
      state.selectedChannel = null;
      await mount();
      expect(find.text('Доступно в текстовом канале'), findsOneWidget);
      expect(t.widget<TextButton>(tab('pins')).onPressed, isNull);
      expect(t.takeException(), isNull);
      await t.pumpWidget(const SizedBox.shrink());
    },
  );
}
