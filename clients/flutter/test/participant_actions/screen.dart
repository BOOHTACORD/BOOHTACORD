import 'package:boohtacord_desktop/src/screens/workspace_ui/participant_actions/commands.dart';
import 'package:boohtacord_desktop/src/screens/workspace_ui/voice_navigation_member_row/component.dart';
import 'package:boohtacord_desktop/src/theme.dart';
import 'package:flutter/material.dart';
import 'package:flutter_test/flutter_test.dart';

import 'fixture.dart';

Future<void> showActions(
  WidgetTester t,
  TestState state,
  GlobalKey root,
  List<String> watching,
  bool large,
) async {
  await t.pumpWidget(
    RepaintBoundary(
      key: root,
      child: MaterialApp(
        debugShowCheckedModeBanner: false,
        theme: guildTheme().copyWith(platform: TargetPlatform.windows),
        builder: (context, child) => MediaQuery(
          data: MediaQuery.of(context)
              .copyWith(textScaler: TextScaler.linear(large ? 2 : 1)),
          child: child!,
        ),
        home: Scaffold(
          body: ParticipantScreenAccess(
            select: watching.add,
            child: Column(
              children: [
                WorkspaceVoiceNavigationMemberRow(
                  state: state,
                  name: 'Борис',
                  accountId: id,
                  muted: false,
                  speaking: false,
                  screenSharing: true,
                ),
                TextButton(onPressed: () {}, child: const Text('Вне меню')),
              ],
            ),
          ),
        ),
      ),
    ),
  );
}
