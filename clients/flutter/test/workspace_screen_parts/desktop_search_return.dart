part of '../workspace_screen_test.dart';

void desktopSearchReturn() {
  testWidgets(
    'desktop search restores context, focus and a live conversation across drawers',
    (t) async {
      t.view.devicePixelRatio = 1;
      t.view.physicalSize = const Size(1440, 800);
      addTearDown(t.view.reset);
      final api = _PortraitApi(withHistory: true, historyCount: 2);
      final state = AppState(api);
      await state.initialize();
      state.voiceAttemptFixture.voiceChannel = _PortraitApi.voiceChannel;
      state.voiceAttemptFixture.voicePhase = VoicePhase.connected;
      await t.pumpWidget(
        MaterialApp(
          theme: guildTheme().copyWith(platform: TargetPlatform.windows),
          home: AnimatedBuilder(
            animation: state,
            builder: (_, _) => WorkspaceScreen(state: state),
          ),
        ),
      );
      await t.pumpAndSettle();
      Finder key(String k) => find.byKey(ValueKey(k));
      expect(key('near-voice-pane'), findsOneWidget);
      await t.tap(find.byTooltip('Поиск сообщений'));
      await t.pumpAndSettle();
      expect(key('near-voice-trigger'), findsOneWidget);
      final field = find.descendant(
        of: key('workspace-search-query'),
        matching: find.byType(TextField),
      );
      await t.enterText(field, 'найденный текст');
      await t.testTextInput.receiveAction(TextInputAction.search);
      await t.pumpAndSettle();
      final result = key('search-result-message-1');
      expect(result, findsOneWidget);
      final count = api.searchRequests.length;
      for (final width in [1008.0, 800.0, 1024.0, 1280.0, 1440.0]) {
        t.view.physicalSize = Size(width, 760);
        await t.pumpAndSettle();
        expect(result, findsOneWidget);
        expect(api.searchRequests.length, count);
        expect(state.voicePhase, VoicePhase.connected);
      }
      await t.tap(result);
      await t.pumpAndSettle();
      expect(state.workspacePanel, WorkspacePanel.searchContext);
      await t.tap(find.text('Вернуться к поиску'));
      await t.pumpAndSettle();
      expect(state.workspacePanel, WorkspacePanel.search);
      expect(t.widget<TextField>(field).controller!.text, 'найденный текст');
      expect(result, findsOneWidget);
      await t.sendKeyEvent(LogicalKeyboardKey.escape);
      await t.pumpAndSettle();
      expect(state.workspacePanel, WorkspacePanel.none);
      expect(key('near-voice-pane'), findsOneWidget);
      expect(t.takeException(), isNull);
      expect(
        FocusManager.instance.primaryFocus?.debugLabel,
        'workspace-search-trigger',
      );
      await t.pumpWidget(const SizedBox.shrink());
      state.dispose();
    },
  );
}
