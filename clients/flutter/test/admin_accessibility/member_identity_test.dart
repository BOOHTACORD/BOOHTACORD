import 'dart:async';

import 'package:boohtacord_desktop/src/models.dart';
import 'package:boohtacord_desktop/src/services/api_client.dart';
import 'package:flutter/material.dart';
import 'package:flutter/services.dart';
import 'package:flutter/rendering.dart';
import 'package:flutter_test/flutter_test.dart';

import 'fixture.dart';

Finder key(String name) => find.byKey(ValueKey(name));

void main() {
  for (final (width, scale) in [(1440.0, 1.0), (1008.0, 2.0)]) {
    testWidgets(
      'long identities and roles remain readable at $width / $scale',
      (tester) async {
        final account = AdminAccount(
          accountId: 'a',
          login: 'login' * 8,
          displayName: 'Ш' * 80,
          role: 'ADMINISTRATOR',
          blocked: false,
          createdAt: DateTime.utc(2026),
          updatedAt: DateTime.utc(2026),
        );
        await mountAdmin(
          tester,
          api: AccessibleAdminApi()..accounts = [account],
          size: Size(width, scale == 1 ? 900 : 720),
          scale: scale,
        );
        final identity = key('admin-identity:a');
        await revealAdminControl(tester, identity);
        await tester.tap(identity);
        await tester.pumpAndSettle();
        for (final label in [
          account.displayName,
          '@${account.login}',
          'Администратор',
        ]) {
          final field = find.text(label).last;
          final paragraph = tester.renderObject<RenderParagraph>(field);
          expect(paragraph.didExceedMaxLines, isFalse, reason: label);
          expect(tester.getRect(field).right, lessThan(width));
        }
        expect(find.text('Сбросить пароль'), findsNothing);
        expect(key('admin-member-actions:a'), findsOneWidget);
        final save = key('save-account:a');
        await revealAdminControl(tester, save);
        expect(
          tester.getRect(save).overlaps(tester.getRect(identity)),
          isFalse,
        );
        expect(tester.takeException(), isNull);
      },
    );
  }

  testWidgets('desktop reset lives in menu and Escape returns to dirty row', (
    tester,
  ) async {
    await mountAdmin(tester, size: const Size(1440, 900));
    expect(find.text('Сбросить пароль'), findsNothing);
    await tester.tap(find.byType(Switch));
    await tester.pumpAndSettle();
    await tester.tap(key('admin-member-actions:account-a'));
    await tester.pumpAndSettle();
    expect(find.text('Сбросить пароль'), findsOneWidget);
    expect(find.text('Голосовой тайм-аут'), findsOneWidget);
    await tester.sendKeyEvent(LogicalKeyboardKey.escape);
    await tester.pumpAndSettle();
    expect(
      tester
          .widget<Focus>(key('admin-member-action-focus:account-a'))
          .focusNode!
          .hasFocus,
      isTrue,
    );
    expect(find.textContaining('Не сохранено'), findsOneWidget);
  });

  for (final status in [403, 409, 503]) {
    testWidgets(
      'save $status stays in its own row with current access and draft',
      (tester) async {
        final api = AccessibleAdminApi()..pendingSave = Completer<void>();
        await mountAdmin(tester, size: const Size(1440, 900), api: api);
        await tester.tap(find.byType(Switch));
        await tester.pumpAndSettle();
        await tester.tap(key('save-account:account-a'));
        await tester.pump();
        api.pendingSave!.completeError(
          ApiFailure('Отказ сервера', status: status),
        );
        await tester.pumpAndSettle();
        final row = key('admin-member-row:account-a');
        expect(
          find.descendant(
            of: row,
            matching: find.textContaining(
              status == 409 ? 'другим администратором' : 'Отказ сервера',
            ),
          ),
          findsOneWidget,
        );
        expect(find.textContaining('Не сохранено'), findsOneWidget);
        expect(find.text('Активен'), findsOneWidget);
      },
    );
  }
}
