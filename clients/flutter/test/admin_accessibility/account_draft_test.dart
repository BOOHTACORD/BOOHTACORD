import 'package:boohtacord_desktop/src/app_state.dart';
import 'package:boohtacord_desktop/src/models.dart';
import 'package:boohtacord_desktop/src/screens/admin_ui/lifecycle/widget.dart';
import 'package:flutter/material.dart';
import 'package:flutter_test/flutter_test.dart';

import 'fixture.dart';

AdminAccount _member(String id, {bool blocked = false, int revision = 1}) =>
    AdminAccount(
      accountId: id,
      login: id,
      displayName: id,
      role: 'MEMBER',
      blocked: blocked,
      createdAt: DateTime.utc(2026),
      updatedAt: DateTime.utc(2026, 1, revision),
    );

class _MembersApi extends AccessibleAdminApi {
  _MembersApi() {
    accounts = [_member('a'), _member('b')];
  }

  final writes = <String>[];
  bool changePeer = false;

  @override
  Future<void> updateAdminAccount({
    required String accountId,
    required String role,
    required bool blocked,
    DateTime? expectedUpdatedAt,
  }) async {
    writes.add(accountId);
    expect(expectedUpdatedAt, DateTime.utc(2026));
    accounts = [
      _member('a', blocked: blocked, revision: 2),
      _member('b', revision: changePeer ? 2 : 1),
    ];
  }
}

Finder _key(String key) => find.byKey(ValueKey(key));

void main() {
  testWidgets('block proposes a change, clean save and cancel never write', (
    tester,
  ) async {
    final api = _MembersApi();
    await mountAdmin(tester, api: api, size: const Size(1440, 900));
    final screen = tester.state<AdminScreenState>(find.byType(AdminScreen));
    final save = _key('save-account:a');
    expect(tester.widget<FilledButton>(save).onPressed, isNull);
    await screen.adminSaveAccount(screen.adminAccounts.first);
    await tester.tap(_key('admin-member-actions:a'));
    await tester.pumpAndSettle();
    await tester.tap(find.text('Заблокировать'));
    await tester.pumpAndSettle();
    expect(find.text('Активен'), findsNWidgets(2));
    expect(find.textContaining('Будет заблокирован'), findsOneWidget);
    expect(tester.widget<FilledButton>(save).onPressed, isNotNull);
    await tester.tap(_key('cancel-account:a'));
    await tester.pumpAndSettle();
    expect(tester.widget<Switch>(find.byType(Switch).first).value, isFalse);
    expect(api.writes, isEmpty);
  });

  testWidgets('dirty admin exit requires an explicit discard', (tester) async {
    final api = _MembersApi();
    final app = await mountAdmin(tester, api: api, size: const Size(1440, 900));
    app.workspacePanel = WorkspacePanel.admin;
    await tester.tap(find.byType(Switch).first);
    await tester.pumpAndSettle();
    app.showChannels();
    await tester.pumpAndSettle();
    await tester.tap(find.text('Отмена'));
    await tester.pumpAndSettle();
    expect(app.workspacePanel, WorkspacePanel.admin);
    expect(tester.widget<Switch>(find.byType(Switch).first).value, isTrue);
    app.showChannels();
    await tester.pumpAndSettle();
    await tester.tap(find.text('Выйти без сохранения'));
    await tester.pumpAndSettle();
    expect(app.workspacePanel, WorkspacePanel.none);
    expect(api.writes, isEmpty);
  });

  for (final concurrent in [false, true]) {
    testWidgets('saving A protects draft B, changed B: $concurrent', (
      tester,
    ) async {
      final api = _MembersApi()..changePeer = concurrent;
      await mountAdmin(tester, api: api, size: const Size(1440, 1000));
      final screen = tester.state<AdminScreenState>(find.byType(AdminScreen));
      for (final target in [
        find.byType(Switch).first,
        find.byType(Switch).last,
      ]) {
        await tester.tap(target);
        await tester.pumpAndSettle();
      }
      await tester.tap(_key('cancel-account:a'));
      await tester.pumpAndSettle();
      expect(screen.adminAccountDrafts['b']!.blocked, isTrue);
      await tester.tap(find.byType(Switch).first);
      await tester.pumpAndSettle();
      await tester.tap(_key('save-account:a'));
      await tester.pumpAndSettle();
      expect(api.writes, ['a']);
      expect(find.text('Заблокирован'), findsOneWidget);
      expect(screen.adminAccountDrafts['b']!.blocked, isTrue);
      expect(screen.adminAccountConflicts.containsKey('b'), concurrent);
      if (!concurrent) {
        expect(
          tester.widget<FilledButton>(_key('save-account:b')).onPressed,
          isNotNull,
        );
      } else {
        expect(find.text('Другой администратор изменил @b'), findsOneWidget);
        await screen.adminSaveAccount(screen.adminAccounts.last);
        expect(api.writes, ['a']);
      }
    });
  }
}
