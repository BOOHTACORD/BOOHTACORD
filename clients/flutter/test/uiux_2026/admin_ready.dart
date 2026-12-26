part of 'admin_scenarios.dart';

bool ready(WidgetTester tester, AdminSection section) {
  if (!_active(tester, section) ||
      find.byType(CircularProgressIndicator).evaluate().isNotEmpty ||
      find.byType(LinearProgressIndicator).evaluate().isNotEmpty) {
    return false;
  }
  switch (section) {
    case AdminSection.members:
      final panel = tester.widget<AdminMembersPanel>(
        find.byType(AdminMembersPanel),
      );
      return !panel.loading &&
          panel.error == null &&
          panel.accountsCount == 1 &&
          tester.widget<TextField>(_key('admin-member-search')).enabled !=
              false;
    case AdminSection.guild:
      return tester
          .widgetList<TextField>(find.byType(TextField))
          .any(
            (field) =>
                field.enabled == true && field.controller?.text == 'Гильдия',
          );
    case AdminSection.roles:
      final roles = tester.state<RolePermissionsState>(
        find.byType(RolePermissionsPanel),
      );
      return !roles.loading &&
          roles.error == null &&
          roles.selected != null &&
          tester
              .widgetList<CheckboxListTile>(find.byType(CheckboxListTile))
              .any((tile) => tile.onChanged != null);
    case AdminSection.channels:
      final admin = tester.state<AdminScreenState>(find.byType(AdminScreen));
      return admin.adminError == null &&
          !admin.adminBusy &&
          _key('admin-topology-category:first').evaluate().isNotEmpty &&
          tester
                  .widget<FilledButton>(
                    find.widgetWithText(FilledButton, 'Создать раздел'),
                  )
                  .onPressed !=
              null;
    case AdminSection.audit:
      final panel = tester.widget<AdminAuditPanel>(
        find.byType(AdminAuditPanel),
      );
      return !panel.loading &&
          panel.error == null &&
          panel.events.isNotEmpty &&
          _has('Показано: 1 из 1');
    case AdminSection.media:
      final panel = tester.widget<AdminMediaMetricsPanel>(
        find.byType(AdminMediaMetricsPanel),
      );
      return !panel.loading &&
          panel.error == null &&
          panel.samples.isNotEmpty &&
          _has('Есть свежие данные');
    case AdminSection.readiness:
      return _has('Сервисы готовы') && _has('PostgreSQL');
  }
}
