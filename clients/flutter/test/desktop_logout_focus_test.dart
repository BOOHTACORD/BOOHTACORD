import 'package:boohtacord_desktop/src/app_state.dart';
import 'package:boohtacord_desktop/src/features/session/own_sessions/model.dart';
import 'package:boohtacord_desktop/src/models.dart';
import 'package:boohtacord_desktop/src/screens/profile_screen.dart';
import 'package:boohtacord_desktop/src/screens/workspace_ui/user_footer/component.dart';
import 'package:boohtacord_desktop/src/services/api_client.dart';
import 'package:flutter/material.dart';
import 'package:flutter/services.dart';
import 'package:flutter_test/flutter_test.dart';

class _LocalApi extends ApiClient {
  @override
  Future<OwnSessionPage> ownSessions([String? cursor]) async =>
      OwnSessionPage(accountId: 'qa', sessions: []);
}

class _LogoutState extends AppState {
  _LogoutState() : super(_LocalApi());
  int attempts = 0;

  @override
  Future<void> logout() async {
    attempts++;
    logoutError = 'Не удалось выйти';
    notifyListeners();
  }
}

void main() {
  testWidgets('desktop logout and retry restore the keyboard trigger', (
    tester,
  ) async {
    final state = _LogoutState()
      ..phase = AppPhase.ready
      ..user = const SessionUser(accountId: 'qa', role: 'MEMBER')
      ..profile = const OwnProfile(
        accountId: 'qa',
        login: 'test',
        displayName: 'Member',
        role: 'MEMBER',
      )
      ..workspacePanel = WorkspacePanel.profile;
    addTearDown(state.dispose);
    await tester.pumpWidget(
      MaterialApp(
        theme: ThemeData(platform: TargetPlatform.windows),
        home: Scaffold(
          body: ListenableBuilder(
            listenable: state,
            builder: (_, _) => Column(
              children: [
                Expanded(child: ProfileScreen(state: state)),
                WorkspaceUserFooter(state: state),
              ],
            ),
          ),
        ),
      ),
    );
    await tester.pumpAndSettle();
    await tester.tap(find.byKey(const ValueKey('profile-tab-security')));
    await tester.pumpAndSettle();
    for (final (prior, label) in [
      (0, 'Выйти из аккаунта'),
      (1, 'Повторить выход'),
    ]) {
      final trigger = find.textContaining(label);
      await tester.ensureVisible(trigger);
      final focus = Focus.of(tester.element(trigger));
      focus.requestFocus();
      await tester.pumpAndSettle();
      expect(focus.hasPrimaryFocus, isTrue);
      for (final confirm in [false, true]) {
        await tester.sendKeyEvent(LogicalKeyboardKey.enter);
        await tester.pumpAndSettle();
        expect(find.byType(AlertDialog), findsOneWidget);
        expect(find.text('Подтвердите выход из аккаунта'), findsOneWidget);
        expect(state.attempts, prior);
        expect(Focus.of(tester.element(find.text('Отмена'))).hasFocus, isTrue);
        if (!confirm) {
          await tester.sendKeyEvent(LogicalKeyboardKey.escape);
        } else {
          await tester.tap(find.text('Выйти'));
        }
        await tester.pumpAndSettle();
        expect(find.byType(AlertDialog), findsNothing);
        expect(state.attempts, prior + (confirm ? 1 : 0));
        if (!confirm) expect(focus.hasPrimaryFocus, isTrue);
      }
    }
  });
}
