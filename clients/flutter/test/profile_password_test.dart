import 'dart:async';
import 'dart:ui' show Tristate;

import 'package:boohtacord_desktop/src/app_state.dart';
import 'package:boohtacord_desktop/src/models.dart';
import 'package:boohtacord_desktop/src/screens/profile_screen.dart';
import 'package:boohtacord_desktop/src/services/api_client.dart';
import 'package:boohtacord_desktop/src/theme.dart';
import 'package:flutter/material.dart';
import 'package:flutter/services.dart';
import 'package:flutter_test/flutter_test.dart';

part 'profile_password/fixture.dart';
part 'profile_password/guard_and_layout.dart';

void main() {
  testWidgets('password hints, reveal, selection and keyboard completion', (
    tester,
  ) async {
    final api = _PasswordApi()..pending = Completer<void>();
    await _mount(tester, api);
    TextField field(Finder target) => tester.widget<TextField>(target);
    expect(field(_current).autofillHints, [AutofillHints.password]);
    expect(field(_next).autofillHints, [AutofillHints.newPassword]);
    expect(field(_current).obscureText && field(_next).obscureText, isTrue);
    expect(field(_next).decoration!.errorText, isNull);
    await tester.enterText(_current, 'a' * 12);
    const selection = TextSelection(baseOffset: 2, extentOffset: 5);
    field(_current).controller!.selection = selection;
    await _tap(tester, find.byTooltip('Показать текущий пароль'));
    expect(field(_current).obscureText, isFalse);
    expect(field(_next).obscureText, isTrue);
    expect(field(_current).controller!.selection, selection);
    final hide = find.byTooltip('Скрыть текущий пароль');
    expect(hide, findsOneWidget);
    expect(
      tester.getSemantics(hide).flagsCollection.isSelected,
      Tristate.isTrue,
    );
    expect(api.requests, 0);
    await tester.enterText(_next, '😀' * 12);
    await tester.sendKeyEvent(LogicalKeyboardKey.tab);
    await tester.pumpAndSettle();
    await tester.sendKeyEvent(LogicalKeyboardKey.enter);
    await tester.pumpAndSettle();
    expect(field(_next).obscureText, isFalse);
    await tester.showKeyboard(_next);
    await tester.testTextInput.receiveAction(TextInputAction.done);
    await tester.pump();
    expect(api.requests, 1);
    expect(tester.widget<FilledButton>(_save).onPressed, isNull);
    api.pending!.complete();
    await tester.pumpAndSettle();
    for (final finder in [_current, _next]) {
      expect(field(finder).controller!.text, isEmpty);
      expect(field(finder).obscureText, isTrue);
    }
    final success = find.text('Пароль изменён. Другие сессии завершены.');
    expect(tester.getSemantics(success).flagsCollection.isLiveRegion, isTrue);
  });

  testWidgets('generic password failures stay local and require manual retry', (
    tester,
  ) async {
    final api = _PasswordApi();
    await _mount(tester, api);
    await tester.enterText(_current, 'a' * 12);
    await tester.enterText(_next, 'b' * 12);
    for (final cause in [
      const ApiFailure('untrusted', status: 400),
      const ApiFailure('untrusted', status: 429),
      const ApiFailure('untrusted', status: 503),
      TimeoutException('untrusted'),
    ]) {
      final before = api.requests;
      api.failure = cause;
      await _tap(tester, _save);
      expect(api.requests, before + 1);
      expect(
        find.byKey(const ValueKey('password-action-error')),
        findsOneWidget,
      );
      expect(find.textContaining('untrusted'), findsNothing);
      for (final finder in [_current, _next]) {
        final field = tester.widget<TextField>(finder);
        expect(field.decoration!.errorText, isNull);
        expect(field.controller!.text, isNotEmpty);
      }
    }
  });

  _registerGuardAndLayout();
}
