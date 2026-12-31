import 'package:boohtacord_desktop/src/features/authorization/permissions/model.dart';
import 'package:boohtacord_desktop/src/screens/workspace_ui/channel_navigation/component.dart';
import 'package:boohtacord_desktop/src/app_state.dart';
import 'package:boohtacord_desktop/src/models.dart';
import 'package:boohtacord_desktop/src/services/api_client.dart';
import 'package:boohtacord_desktop/src/theme.dart';
import 'package:flutter/gestures.dart';
import 'package:flutter/material.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:shared_preferences/shared_preferences.dart';

const text = GuildChannel(
  id: 'text',
  name: 'Common',
  kind: ChannelKind.text,
  admissionClosed: false,
);
const voice = GuildChannel(
  id: 'voice',
  name: 'Team',
  kind: ChannelKind.voice,
  admissionClosed: false,
);
const category = ChannelCategory(
  id: 'c',
  name: 'Rooms',
  channels: [text, voice],
);

Future<AppState> mountNavigation(
  WidgetTester t, {
  bool manage = false,
  Alignment alignment = Alignment.topLeft,
  double textScale = 1,
}) async {
  SharedPreferences.setMockInitialValues({});
  final state = AppState(ApiClient())
    ..user = const SessionUser(accountId: 'a', role: 'MEMBER')
    ..profile = const OwnProfile(
      accountId: 'a',
      login: 'test',
      displayName: 'Owner',
      role: 'MEMBER',
    )
    ..topology = const ChannelTopology(revision: 1, categories: [category]);
  addTearDown(state.dispose);
  state.workspace.selectedChannel = text;
  if (manage) {
    state.permissions.snapshot = const PermissionSnapshot(
      accountId: 'a',
      role: GuildRole.member,
      revision: 1,
      values: {
        GuildPermission.textDelete: true,
        GuildPermission.voiceDelete: true,
      },
    );
  }
  await t.pumpWidget(
    MaterialApp(
      theme: guildTheme().copyWith(platform: TargetPlatform.windows),
      builder: (context, child) => MediaQuery(
        data: MediaQuery.of(context)
            .copyWith(textScaler: TextScaler.linear(textScale)),
        child: child!,
      ),
      home: Scaffold(
        body: Align(
          alignment: alignment,
          child: SizedBox(
            width: 290,
            child: SingleChildScrollView(
              child: WorkspaceChannelNavigation(state: state),
            ),
          ),
        ),
      ),
    ),
  );
  await t.pumpAndSettle();
  return state;
}

Future<void> rightClick(WidgetTester t, String label) async {
  await t.tap(
    find.text(label),
    kind: PointerDeviceKind.mouse,
    buttons: kSecondaryMouseButton,
  );
  await t.pumpAndSettle();
}
