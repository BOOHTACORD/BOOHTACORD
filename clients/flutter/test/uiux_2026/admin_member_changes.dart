part of 'admin_scenarios.dart';

void _memberChanges() {
  testWidgets('member current, proposed and conflicting access are distinct', (
    tester,
  ) async {
    final api = ScenarioAdminApi();
    AdminAccount member(int revision) => AdminAccount(
      accountId: 'account-a',
      login: 'demo',
      displayName: 'Участник',
      role: 'MEMBER',
      blocked: false,
      createdAt: DateTime.utc(2026),
      updatedAt: DateTime.utc(2026, 1, revision),
    );
    api.accounts = [member(1)];
    final flow = await _mount(tester, api, AdminSection.members);
    final save = _key('save-account:account-a');
    await flow.checkpoint(
      'flutter-admin-members-current',
      'current',
      () =>
          _has('Активен') &&
          tester.widget<FilledButton>(save).onPressed == null,
    );
    await flow.tap(
      _key('admin-member-actions:account-a'),
      CaptureStep.openMenu,
    );
    await tester.pumpAndSettle();
    await flow.tap(find.text('Заблокировать'), CaptureStep.editMember);
    await tester.pumpAndSettle();
    await flow.checkpoint(
      'flutter-admin-members-dirty',
      'dirty',
      () =>
          _has('Активен') &&
          _has('Будет заблокирован') &&
          tester.widget<FilledButton>(save).onPressed != null,
    );
    api.accounts = [member(2)];
    flow.record(CaptureStep.changeMember);
    await flow.tap(find.text('Обновить'), CaptureStep.refresh);
    await flow.checkpoint(
      'flutter-admin-members-conflict',
      'conflict',
      () =>
          _has('Другой администратор изменил') &&
          _has('Будет заблокирован') &&
          tester.widget<FilledButton>(save).onPressed == null,
    );
  });
}
