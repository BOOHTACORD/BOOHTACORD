part of '../profile_password_test.dart';

class _PasswordApi extends ApiClient {
  int requests = 0;
  Object? failure;
  Completer<void>? pending;

  @override
  Future<void> changePassword(
    String currentPassword,
    String newPassword,
  ) async {
    requests++;
    if (failure case final error?) throw error;
    await pending?.future;
  }
}

final _current = find.byType(TextField).first;
final _next = find.byType(TextField).last;
final _save = find.widgetWithText(FilledButton, 'Обновить пароль');

Future<AppState> _mount(
  WidgetTester tester,
  _PasswordApi api, {
  Size size = const Size(800, 680),
  double scale = 1,
}) async {
  tester.view.devicePixelRatio = 1;
  tester.view.physicalSize = size;
  addTearDown(tester.view.reset);
  final state = AppState(api)
    ..workspace.profileSection = ProfileSection.security
    ..profile = const OwnProfile(
      accountId: 'fixture-a',
      login: 'sample',
      displayName: 'Участник',
      role: 'MEMBER',
    );
  addTearDown(state.dispose);
  await tester.pumpWidget(
    MaterialApp(
      theme: guildTheme(),
      builder: (context, child) => MediaQuery(
        data: MediaQuery.of(context)
            .copyWith(textScaler: TextScaler.linear(scale)),
        child: child!,
      ),
      home: Scaffold(
        body: ListenableBuilder(
          listenable: state,
          builder: (_, _) => ProfileScreen(state: state),
        ),
      ),
    ),
  );
  await tester.pumpAndSettle();
  return state;
}

Future<void> _tap(WidgetTester tester, Finder target) async {
  await tester.ensureVisible(target);
  await tester.pumpAndSettle();
  await tester.tap(target);
  await tester.pumpAndSettle();
}
