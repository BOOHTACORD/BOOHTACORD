import 'package:boohtacord_desktop/src/screens/workspace_ui/voice_navigation_members/component.dart';
import 'package:boohtacord_desktop/src/theme.dart';
import 'package:boohtacord_desktop/src/widgets/authenticated_avatar.dart';
import 'package:flutter/material.dart';
import 'package:flutter_test/flutter_test.dart';

import '../uiux_2026/capture_support.dart';
import 'speaking_fakes.dart';

class Sidebar {
  final state = SidebarState();
  Local local = Local();
  final peer = Remote();
  final key = GlobalKey();

  Future<void> start(WidgetTester t) async {
    await loadUiuxVisualCaptureFonts();
    addTearDown(state.dispose);
    addTearDown(state.microphoneControlsRuntime.dispose);
    addTearDown(local.changes.dispose);
    await show(t);
  }

  Future<void> show(WidgetTester t) => t.pumpWidget(
    MaterialApp(
      debugShowCheckedModeBanner: false,
      theme: guildTheme().copyWith(platform: TargetPlatform.windows),
      home: Scaffold(
        body: Center(
          child: RepaintBoundary(
            key: key,
            child: SizedBox(
              width: 264,
              height: 128,
              child: ColoredBox(
                color: GcColors.surface,
                child: WorkspaceVoiceNavigationMembers(
                  state: state,
                  localParticipant: local,
                  remoteParticipants: [peer],
                ),
              ),
            ),
          ),
        ),
      ),
    ),
  );

  Future<void> capture(WidgetTester t, String label) => captureUiuxBoundary(
    t,
    find.byKey(key),
    fileName: 'windows-speaking-$label.png',
    pixelRatio: 2,
  );

  void expectRings(WidgetTester t, {bool self = false, bool remote = false}) {
    final avatars = t.widgetList<AuthenticatedAvatar>(
      find.byType(AuthenticatedAvatar),
    );
    expect(avatars.map((avatar) => avatar.name), ['Борис', 'Вы']);
    expect(avatars.map((avatar) => avatar.borderColor), [
      remote ? GcColors.success : null,
      self ? GcColors.success : null,
    ]);
    expect(avatars.map((avatar) => avatar.borderWidth), [
      remote ? 2 : 0,
      self ? 2 : 0,
    ]);
  }
}
