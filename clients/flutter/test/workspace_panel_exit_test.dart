import 'package:boohtacord_desktop/src/app_state.dart';
import 'package:boohtacord_desktop/src/models.dart';
import 'package:boohtacord_desktop/src/screens/profile_screen.dart';
import 'package:boohtacord_desktop/src/screens/workspace_ui/user_footer/component.dart';
import 'package:boohtacord_desktop/src/services/api_client.dart';
import 'package:flutter/material.dart';
import 'package:flutter/services.dart';
import 'package:flutter_test/flutter_test.dart';

class _Api extends ApiClient {
  @override
  Future<ChatMessagePage> messagePage(
    String channelId, {
    String? before,
    String? at,
  }) async => const ChatMessagePage(messages: []);

  @override
  Future<ChannelTopology> topology() async => const ChannelTopology(
    revision: 1,
    categories: [
      ChannelCategory(
        id: 'cat',
        name: 'Group',
        channels: [
          GuildChannel(
            id: 'text',
            name: 'Text',
            kind: ChannelKind.text,
            admissionClosed: false,
          ),
        ],
      ),
    ],
  );
}

class _State extends AppState {
  _State() : super(_Api());
  int calls = 0;
  @override
  Future<void> logout() async {
    calls++;
    logoutError = 'Не удалось выйти';
    notifyListeners();
  }
}

Future<_State> _mount(WidgetTester tester, {TargetPlatform? platform}) async {
  tester.view.devicePixelRatio = 1;
  tester.view.physicalSize = const Size(1440, 900);
  addTearDown(tester.view.reset);
  final state = _State()
    ..phase = AppPhase.ready
    ..user = const SessionUser(accountId: 'a', role: 'MEMBER')
    ..profile = const OwnProfile(
      accountId: 'a',
      login: 'test',
      displayName: 'Member',
      role: 'MEMBER',
    )
    ..workspacePanel = WorkspacePanel.profile;
  addTearDown(state.dispose);
  await tester.pumpWidget(
    MaterialApp(
      theme: ThemeData(platform: platform),
      home: Scaffold(
        body: ListenableBuilder(
          listenable: state,
          builder: (context, _) => Row(
            children: [
              SizedBox(width: 290, child: WorkspaceUserFooter(state: state)),
              if (state.workspacePanel == WorkspacePanel.profile)
                Expanded(child: ProfileScreen(state: state)),
            ],
          ),
        ),
      ),
    ),
  );
  await tester.pumpAndSettle();
  return state;
}

Future<void> _menu(WidgetTester tester, String item) async {
  await tester.tap(find.byTooltip('Настройки аккаунта'));
  await tester.pumpAndSettle();
  await tester.tap(find.text(item).last);
  await tester.pumpAndSettle();
}

void main() {
  testWidgets(
    'personal desktop menu selects destinations without closing profile',
    (tester) async {
      final state = await _mount(tester, platform: TargetPlatform.windows);
      await tester.tap(find.byTooltip('Личные настройки'));
      await tester.pumpAndSettle();
      await tester.sendKeyEvent(LogicalKeyboardKey.escape);
      await tester.pumpAndSettle();
      await tester.sendKeyEvent(LogicalKeyboardKey.space);
      await tester.pumpAndSettle();
      expect(
        find.byKey(const ValueKey('settings-item-profile')),
        findsOneWidget,
      );
      await tester.sendKeyEvent(LogicalKeyboardKey.escape);
      await tester.pumpAndSettle();
      for (final section in [
        ProfileSection.notifications,
        ProfileSection.security,
        ProfileSection.about,
        ProfileSection.profile,
      ]) {
        await tester.tap(find.byTooltip('Личные настройки'));
        await tester.pumpAndSettle();
        final labels = find
            .byType(PopupMenuItem<String>)
            .evaluate()
            .map((entry) => (entry.widget as PopupMenuItem<String>).value);
        expect(labels, [
          'profile',
          'audio',
          'notifications',
          'security',
          'about',
        ]);
        await tester.tap(find.byKey(ValueKey('settings-item-${section.name}')));
        await tester.pumpAndSettle();
        expect(state.workspacePanel, WorkspacePanel.profile);
        expect(state.workspace.profileSection, section);
      }
      await tester.enterText(find.byType(TextField).first, 'My draft');
      await tester.tap(find.byTooltip('Личные настройки'));
      await tester.pumpAndSettle();
      await tester.tap(find.byKey(const ValueKey('settings-item-security')));
      await tester.pumpAndSettle();
      await tester.tap(find.text('Отмена'));
      await tester.pumpAndSettle();
      expect(find.text('My draft'), findsOneWidget);
      await tester.tap(find.byTooltip('Личные настройки'));
      await tester.pumpAndSettle();
      await tester.tap(find.byKey(const ValueKey('settings-item-audio')));
      await tester.pumpAndSettle();
      await tester.tap(find.text('Выйти без сохранения'));
      await tester.pumpAndSettle();
      expect(state.workspacePanel, WorkspacePanel.audio);
    },
  );

  testWidgets(
    'dirty footer navigation retains the draft and locks the first destination',
    (tester) async {
      final state = await _mount(tester);
      await tester.enterText(find.byType(TextField).first, 'Draft');
      await _menu(tester, 'Настройки аудио');
      expect(state.workspacePanel, WorkspacePanel.profile);
      expect(find.text('Несохранённые изменения'), findsOneWidget);
      await tester.tap(find.text('Отмена'));
      await tester.pumpAndSettle();
      expect(find.text('Draft'), findsOneWidget);
      state.openSearchPanel();
      state.showChannels();
      await tester.pumpAndSettle();
      expect(state.workspacePanel, WorkspacePanel.profile);
      await tester.tap(find.text('Выйти без сохранения'));
      await tester.pumpAndSettle();
      expect(state.workspacePanel, WorkspacePanel.search);
    },
  );

  testWidgets('background channel refresh cannot dismiss an editor', (
    tester,
  ) async {
    final state = await _mount(tester);
    await tester.enterText(find.byType(TextField).first, 'Draft');
    await state.refreshTopology();
    await tester.pumpAndSettle();
    expect(state.workspacePanel, WorkspacePanel.profile);
    expect(find.text('Draft'), findsOneWidget);
  });

  testWidgets(
    'escape keeps selection, voice and DM commands wait for consent',
    (tester) async {
      final state = await _mount(tester);
      await tester.enterText(find.byType(TextField).first, 'Draft');
      final field = tester.widget<EditableText>(
        find.byType(EditableText).first,
      );
      const selection = TextSelection(baseOffset: 1, extentOffset: 3);
      field.controller.selection = selection;
      const voice = GuildChannel(
        id: 'voice',
        name: 'Voice',
        kind: ChannelKind.voice,
        admissionClosed: false,
      );
      for (final command in <VoidCallback>[
        () => state.enterVoiceChannel(voice),
        () => state.showDirectMessages(),
        () => state.toggleWorkspacePanel(WorkspacePanel.profile),
      ]) {
        command();
        await tester.pumpAndSettle();
        expect(find.text('Несохранённые изменения'), findsOneWidget);
        await tester.sendKeyEvent(LogicalKeyboardKey.escape);
        await tester.pumpAndSettle();
        expect(field.controller.selection, selection);
        expect(field.focusNode.hasFocus, isTrue);
        expect(state.selectedChannel, isNull);
        expect(state.navigationSection, NavigationSection.channels);
        expect(state.workspacePanel, WorkspacePanel.profile);
      }
    },
  );

  testWidgets('footer asks before logout and exposes a failed attempt', (
    tester,
  ) async {
    final state = await _mount(tester);
    state.screenSharePhase = ScreenSharePhase.sharing;
    await _menu(tester, 'Выйти');
    expect(state.calls, 0);
    expect(find.textContaining('демонстрация'), findsOneWidget);
    await tester.tap(find.text('Отмена'));
    await tester.pumpAndSettle();
    expect(state.calls, 0);
    await _menu(tester, 'Выйти');
    await tester.tap(find.text('Выйти').last);
    await tester.pumpAndSettle();
    expect(state.calls, 1);
    expect(find.textContaining('Не удалось выйти'), findsWidgets);
  });
}
