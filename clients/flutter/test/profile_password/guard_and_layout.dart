part of '../profile_password_test.dart';

void _registerGuardAndLayout() {
  testWidgets(
    'leaving security discards only after consent and keeps the name draft',
    (tester) async {
      final api = _PasswordApi();
      await _mount(tester, api);
      final profile = find.byKey(const ValueKey('profile-tab-profile'));
      final security = find.byKey(const ValueKey('profile-tab-security'));
      await _tap(tester, profile);
      await tester.enterText(_current, 'Имя для проверки');
      await _tap(tester, security);
      await tester.enterText(_next, 'z' * 12);
      await _tap(tester, find.byTooltip('Показать новый пароль'));
      await _tap(tester, profile);
      await _tap(tester, find.text('Отмена'));
      expect(tester.widget<TextField>(_next).controller!.text.length, 12);
      await _tap(tester, profile);
      await _tap(tester, find.text('Выйти без сохранения'));
      expect(
        tester.widget<TextField>(_current).controller!.text,
        'Имя для проверки',
      );
      await _tap(tester, security);
      expect(tester.widget<TextField>(_next).obscureText, isTrue);
      expect(tester.widget<TextField>(_next).controller!.text, isEmpty);
      expect(api.requests, 0);
    },
  );

  for (final size in [const Size(800, 680), const Size(1280, 800)]) {
    for (final scale in [1.0, 1.5, 2.0]) {
      testWidgets(
        'password policy, invalid focus and scroll at $size / $scale',
        (tester) async {
          final api = _PasswordApi();
          await _mount(tester, api, size: size, scale: scale);
          final rule = find.textContaining('12 до 128');
          expect(rule, findsOneWidget);
          await tester.ensureVisible(rule);
          await tester.pumpAndSettle();
          expect(
            tester.getRect(rule).bottom,
            lessThanOrEqualTo(size.height + 1),
          );
          await tester.enterText(_current, '😀' * 12);
          await tester.enterText(_next, '😀' * 11);
          await _tap(tester, _save);
          expect(api.requests, 0);
          expect(
            tester.widget<TextField>(_current).decoration!.errorText,
            isNull,
          );
          expect(
            tester.widget<TextField>(_next).decoration!.errorText,
            isNotNull,
          );
          expect(tester.widget<TextField>(_next).focusNode!.hasFocus, isTrue);
          expect(tester.takeException(), isNull);
        },
      );
    }
  }
}
