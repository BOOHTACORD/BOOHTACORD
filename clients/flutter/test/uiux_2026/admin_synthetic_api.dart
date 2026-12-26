import 'dart:async';

import 'package:boohtacord_desktop/src/features/admin/guild_settings/model.dart';
import 'package:boohtacord_desktop/src/features/admin/role_permissions/model.dart';
import 'package:boohtacord_desktop/src/features/admin/readiness/model.dart';
import 'package:boohtacord_desktop/src/features/admin/telemetry/model.dart';
import 'package:boohtacord_desktop/src/features/admin/shell/section_tabs.dart';
import 'package:boohtacord_desktop/src/models.dart';
import 'package:boohtacord_desktop/src/services/api_client.dart';

import '../admin_accessibility/api_fixture.dart';

part 'admin_fixture_samples.dart';

class ScenarioAdminApi extends AccessibleAdminApi {
  ScenarioAdminApi({this.hold, this.empty = false}) {
    if (empty) {
      accounts = [];
      current = const ChannelTopology(revision: 1, categories: []);
    }
  }

  final AdminSection? hold;
  final bool empty;
  final release = Completer<void>();
  bool requested = false;

  Future<void> _request(AdminSection section) async {
    if (section == hold) {
      requested = true;
      await release.future;
      throw const ApiFailure('Форма недоступна.', status: 503);
    }
  }

  @override
  Future<AdminAccountPage> listAdminAccounts({
    String? cursor,
    int limit = 100,
  }) async {
    await _request(AdminSection.members);
    return super.listAdminAccounts(cursor: cursor, limit: limit);
  }

  @override
  Future<AdminAuditPage> listAdminAudit({
    String? before,
    int limit = 100,
  }) async {
    await _request(AdminSection.audit);
    return AdminAuditPage(
      events: [
        if (!empty)
          AdminAuditEvent(
            id: 'test',
            eventType: 'CHANNEL_CREATED',
            createdAt: DateTime.utc(2026),
            actorLogin: 'fixture',
          ),
      ],
    );
  }

  @override
  Future<List<AdminScreenSample>> listAdminScreenMetrics() async {
    await _request(AdminSection.media);
    return [if (!empty) _screenSample()];
  }

  @override
  Future<void> createCategory(String name) => _request(AdminSection.channels);

  @override
  Future<RolePolicyPage> loadRolePolicies() async {
    await _request(AdminSection.roles);
    return super.loadRolePolicies();
  }

  @override
  Future<GuildSettings> readGuildSettings() async {
    await _request(AdminSection.guild);
    return super.readGuildSettings();
  }

  @override
  Future<TelemetrySettings> readTelemetrySettings() async =>
      _telemetrySettings();

  @override
  Future<AdminReadiness> inspectAdminReadiness() async {
    await _request(AdminSection.readiness);
    return _serviceReadiness();
  }
}
