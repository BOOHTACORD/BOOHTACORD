import 'package:boohtacord_desktop/src/app_state.dart';
import 'package:boohtacord_desktop/src/features/session/own_sessions/model.dart';
import 'package:boohtacord_desktop/src/models.dart';
import 'package:boohtacord_desktop/src/screens/profile_screen.dart';
import 'package:boohtacord_desktop/src/services/api_client.dart';
import 'package:boohtacord_desktop/src/theme.dart';
import 'package:flutter/gestures.dart';
import 'package:flutter/material.dart';
import 'package:flutter/services.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:shared_preferences/shared_preferences.dart';
part 'desktop_profile_toolbar.dart';

void main() {
  toolbarExitTests();
  testWidgets('Windows profile cancel and retry', (t) async {
    SharedPreferences.setMockInitialValues({});
    final state = _State()
      ..phase = AppPhase.ready
      ..user = const SessionUser(accountId: 'qa', role: 'MEMBER')
      ..profile = _profile('Участник')
      ..workspacePanel = WorkspacePanel.profile;
    addTearDown(state.dispose);
    await t.pumpWidget(
      MaterialApp(
        theme: guildTheme().copyWith(platform: TargetPlatform.windows),
        home: ListenableBuilder(
          listenable: state,
          builder: (_, _) => Scaffold(body: ProfileScreen(state: state)),
        ),
      ),
    );
    await t.pumpAndSettle();
    Future<void> tap(Finder target) async {
      await t.ensureVisible(target);
      await t.pumpAndSettle();
      await t.tap(target, kind: PointerDeviceKind.mouse);
      await t.pumpAndSettle();
    }

    final about = find.byKey(const ValueKey('profile-tab-about'));
    final name = find.byType(TextField).first;
    const edited = 'Новый участник';
    await t.enterText(name, edited);
    final field = t.widget<EditableText>(find.byType(EditableText).first);
    const selection = TextSelection(baseOffset: 1, extentOffset: 4);
    field.controller.selection = selection;
    await t.pumpAndSettle();
    await tap(about);
    expect(find.text('Несохранённые изменения'), findsOneWidget);
    await t.sendKeyEvent(LogicalKeyboardKey.escape);
    await t.pumpAndSettle();
    expect(field.controller.text, edited);
    expect(field.controller.selection, selection);
    expect(field.focusNode.hasPrimaryFocus, isTrue);
    expect(state.writes, isEmpty);
    final save = find.text('Сохранить профиль');
    await tap(save);
    expect(state.writes, [edited]);
    expect(find.text('Проверка сети'), findsOneWidget);
    expect(field.controller.text, edited);
    await tap(save);
    expect(state.writes, [edited, edited]);
    expect(find.text('Имя профиля сохранено.'), findsOneWidget);
    await tap(about);
    expect(find.byType(AlertDialog), findsNothing);
    await tap(find.byKey(const ValueKey('profile-tab-profile')));
    expect(t.widget<TextField>(name).controller!.text, edited);
    final security = find.byKey(const ValueKey('profile-tab-security'));
    await tap(security);
    final next = find.byType(TextField).last;
    TextField entry(Finder target) => t.widget<TextField>(target);
    expect(entry(name).autofillHints, [AutofillHints.password]);
    expect(entry(next).autofillHints, [AutofillHints.newPassword]);
    await tap(find.byTooltip('Показать новый пароль'));
    expect(entry(next).obscureText, isFalse);
    await t.enterText(next, 'x' * 12);
    entry(next).controller!.selection = selection;
    await t.pumpAndSettle();
    await tap(about);
    await tap(find.text('Отмена'));
    expect(entry(next).controller!.text.length, 12);
    expect(entry(next).focusNode!.hasPrimaryFocus, isTrue);
    expect(entry(next).controller!.selection, selection);
    await tap(about);
    await tap(find.text('Выйти без сохранения'));
    await tap(security);
    expect(entry(next).controller!.text, isEmpty);
    expect(entry(next).obscureText, isTrue);
  });
}
