part of 'desktop_profile_navigation_test.dart';

class _Local extends ApiClient {
  @override
  Future<OwnSessionPage> ownSessions([String? cursor]) async =>
      OwnSessionPage(accountId: 'qa', sessions: []);
}

OwnProfile _profile(String name) => OwnProfile(
  accountId: 'qa',
  login: 'sample',
  displayName: name,
  role: 'MEMBER',
);

class _State extends AppState {
  _State() : super(_Local());
  final writes = <String>[];
  @override
  Future<bool> saveDisplayName(String value) async {
    writes.add(value);
    if (writes.length == 1) {
      reportError('Проверка сети');
      return false;
    }
    clearError();
    profile = _profile(value);
    notifyListeners();
    return true;
  }
}

void toolbarExitTests() {
  testWidgets('dirty profile guards back, close and system pop', (t) async {
    SharedPreferences.setMockInitialValues({});
    final state = _State()
      ..phase = AppPhase.ready
      ..user = const SessionUser(accountId: 'qa', role: 'MEMBER')
      ..profile = _profile('Участник')
      ..workspacePanel = WorkspacePanel.profile;
    addTearDown(state.dispose);
    final exits = <String>[];
    await t.pumpWidget(
      MaterialApp(
        theme: guildTheme().copyWith(platform: TargetPlatform.windows),
        home: Scaffold(
          body: ProfileScreen(
            state: state,
            onClose: () => exits.add('close'),
            onBack: () => exits.add('back'),
          ),
        ),
      ),
    );
    await t.pumpAndSettle();
    final name = find.byType(TextField).first;
    const draft = 'Новое имя';
    await t.enterText(name, draft);
    final field = t.widget<EditableText>(find.byType(EditableText).first);
    const selection = TextSelection(baseOffset: 1, extentOffset: 3);
    field.controller.selection = selection;
    await t.pumpAndSettle();
    for (final action in ['Закрыть настройки', 'Назад', 'pop']) {
      if (action == 'pop') {
        await t.binding.handlePopRoute();
      } else {
        await t.tap(find.byTooltip(action), kind: PointerDeviceKind.mouse);
      }
      await t.pumpAndSettle();
      expect(find.text('Несохранённые изменения'), findsOneWidget);
      await t.sendKeyEvent(LogicalKeyboardKey.escape);
      await t.pumpAndSettle();
      expect(exits, isEmpty);
      expect(field.controller.text, draft);
      expect(field.focusNode.hasPrimaryFocus, isTrue, reason: action);
      expect(field.controller.selection, selection);
    }
    await t.tap(find.byTooltip('Закрыть настройки'));
    await t.pumpAndSettle();
    await t.tap(find.text('Выйти без сохранения'));
    await t.pumpAndSettle();
    expect(exits, ['close']);
    expect(state.writes, isEmpty);
  });
}
