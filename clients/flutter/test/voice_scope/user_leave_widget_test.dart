import 'package:boohtacord_desktop/src/app_state.dart';
import 'package:boohtacord_desktop/src/models.dart';
import 'package:boohtacord_desktop/src/screens/workspace_screen.dart';
import 'package:boohtacord_desktop/src/theme.dart';
import 'package:flutter/material.dart';
import 'package:flutter/services.dart';
import 'package:flutter_test/flutter_test.dart';

import '../support/voice_attempt_fixture.dart';
import 'user_leave_fixture.dart';

void main() {
  for (final closed in [false, true]) {
    testWidgets(
      'explicit exit from ${closed ? 'closed admission notice' : 'voice dock'}',
      (t) async {
        const audio = MethodChannel('boohtacord/audio_devices');
        final messenger =
            TestDefaultBinaryMessengerBinding.instance.defaultBinaryMessenger;
        messenger.setMockMethodCallHandler(audio, (_) async => null);
        addTearDown(() => messenger.setMockMethodCallHandler(audio, null));
        final f = LeaveFixture();
        addTearDown(f.dispose);
        t.view.devicePixelRatio = 1;
        t.view.physicalSize = const Size(1280, 780);
        addTearDown(t.view.reset);
        final room = GuildChannel(
          id: 'voice',
          name: 'Voice',
          kind: ChannelKind.voice,
          admissionClosed: closed,
        );
        final state = f.state
          ..phase = AppPhase.ready
          ..user = const SessionUser(accountId: 'a', role: 'MEMBER')
          ..topology = ChannelTopology(
            revision: 1,
            categories: [
              ChannelCategory(id: 'general', name: 'General', channels: [room]),
            ],
          )
          ..selectedChannel = room;
        state.voiceAttemptFixture
          ..voiceChannel = room
          ..room = null;
        await t.pumpWidget(
          MaterialApp(
            theme: guildTheme().copyWith(platform: TargetPlatform.windows),
            home: WorkspaceScreen(state: state),
          ),
        );
        await t.pumpAndSettle();
        const label = 'Выйти из голосового канала';
        final action = closed ? find.text(label) : find.byTooltip(label);
        expect(action.hitTestable(), findsOneWidget);
        state.voiceAttemptFixture.room = f.room;
        await t.tap(action);
        await t.pumpAndSettle();
        expect(f.room.disconnected, 1);
        expect(f.releases.length, 1);
        expect(f.marked, isTrue);
        await t.pumpWidget(const SizedBox.shrink());
      },
    );
  }
}
