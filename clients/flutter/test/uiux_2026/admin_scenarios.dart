import 'dart:ui' show Tristate;

import 'package:boohtacord_desktop/src/app_state.dart';
import 'package:boohtacord_desktop/src/features/admin/audit/panel.dart';
import 'package:boohtacord_desktop/src/features/admin/media_metrics/panel.dart';
import 'package:boohtacord_desktop/src/features/admin/members/panel.dart';
import 'package:boohtacord_desktop/src/features/admin/role_permissions/lifecycle/state.dart';
import 'package:boohtacord_desktop/src/features/admin/role_permissions/panel.dart';
import 'package:boohtacord_desktop/src/features/admin/shell/section_tabs.dart';
import 'package:boohtacord_desktop/src/models.dart';
import 'package:boohtacord_desktop/src/screens/admin_ui/lifecycle/widget.dart';
import 'package:boohtacord_desktop/src/theme.dart';
import 'package:flutter/material.dart';
import 'package:flutter_test/flutter_test.dart';

import 'admin_synthetic_api.dart';
import 'capture_support.dart';
export 'admin_synthetic_api.dart';

part 'admin_ready.dart';
part 'admin_response_states.dart';
part 'admin_member_changes.dart';

CaptureStep openSection(AdminSection section) => switch (section) {
  AdminSection.members => CaptureStep.openMembers,
  AdminSection.guild => CaptureStep.openGuild,
  AdminSection.roles => CaptureStep.openRoles,
  AdminSection.channels => CaptureStep.openChannels,
  AdminSection.audit => CaptureStep.openAudit,
  AdminSection.media => CaptureStep.openMedia,
  AdminSection.readiness => CaptureStep.openReadiness,
};

Finder _key(String key) => find.byKey(ValueKey(key));
bool _has(String label) => find.textContaining(label).evaluate().isNotEmpty;
bool _active(WidgetTester tester, AdminSection section) =>
    tester
        .getSemantics(_key('admin-section-tab-${section.name}'))
        .getSemanticsData()
        .flagsCollection
        .isSelected ==
    Tristate.isTrue;

Future<CaptureScenario> _mount(
  WidgetTester tester,
  ScenarioAdminApi api,
  AdminSection section,
) async {
  tester.view.devicePixelRatio = 2;
  tester.view.physicalSize = const Size(2880, 1800);
  addTearDown(tester.view.reset);
  await loadUiuxVisualCaptureFonts();
  final state = AppState(api)..topology = api.current;
  addTearDown(state.dispose);
  final key = GlobalKey();
  await tester.pumpWidget(
    RepaintBoundary(
      key: key,
      child: MaterialApp(
        theme: guildTheme().copyWith(platform: TargetPlatform.windows),
        debugShowCheckedModeBanner: false,
        home: Scaffold(body: AdminScreen(state: state)),
      ),
    ),
  );
  final flow = CaptureScenario(tester, find.byKey(key));
  if (section != AdminSection.members) {
    await flow.tap(
      _key('admin-section-tab-${section.name}'),
      openSection(section),
    );
  } else {
    flow.record(CaptureStep.openMembers);
  }
  return flow;
}

void adminStateScenarios() {
  _responseStates();
  _memberChanges();
}
