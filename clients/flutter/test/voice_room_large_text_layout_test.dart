import 'package:boohtacord_desktop/src/screens/workspace_ui/voice_participant_card/component.dart';
import 'package:boohtacord_desktop/src/app_state.dart';
import 'package:boohtacord_desktop/src/screens/workspace_ui/voice_participant_room/component.dart';
import 'package:boohtacord_desktop/src/services/api_client.dart';
import 'package:flutter/material.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:livekit_client/livekit_client.dart';
import 'package:livekit_client/src/proto/livekit_models.pb.dart' as lk;

void main() {
  testWidgets('participant identity and watcher keep independent volume target', (
    tester,
  ) async {
    final state = AppState(ApiClient());
    addTearDown(state.dispose);
    final collisions = <String>[];
    for (final width in [200.0, 239.0, 240.0, 280.0]) {
      for (final scale in [1.0, 1.5, 2.0]) {
        for (final length in [64, 80]) {
          final name = 'Ж' * length;
          await tester.pumpWidget(
            MaterialApp(
              home: MediaQuery(
                data: MediaQueryData(textScaler: TextScaler.linear(scale)),
                child: Scaffold(
                  body: SizedBox(
                    width: width + 28,
                    child: WorkspaceVoiceParticipantCard(
                      state: state,
                      name: name,
                      avatarUrl: null,
                      memberAccountId: 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa',
                      muted: length == 80,
                      speaking: length == 64,
                      watchingScreen: true,
                      hasScreen: length == 64,
                      volume: 100,
                      onVolumeChanged: (_) {},
                    ),
                  ),
                ),
              ),
            ),
          );
          final menu = tester.getRect(
            find.byTooltip('Настройки громкости $name'),
          );
          final watcher = find.text('Смотрит трансляцию');
          final status = tester.getRect(watcher);
          final title = tester.getRect(find.text(name));
          final icon = tester.getRect(
            find.byIcon(length == 80 ? Icons.mic_off : Icons.graphic_eq),
          );
          final size = tester.widget<Text>(watcher).style!.fontSize!;
          if ([status, title, icon].any(menu.overlaps) || size != 11) {
            collisions.add(
              'details=$width scale=$scale menu=$menu status=$status name=$title mic=$icon font=$size',
            );
          }
          expect(find.byTooltip(name), findsOneWidget);
          expect(menu.right, lessThanOrEqualTo(width + 14));
          expect(
            find.byTooltip('Настройки громкости $name').hitTestable(),
            findsOneWidget,
          );
          expect(tester.takeException(), isNull);
        }
      }
    }
    expect(collisions, isEmpty);
  });
  for (final scale in [1.0, 2.0]) {
    testWidgets('320dp voice cards remain readable at text scale $scale', (
      tester,
    ) async {
      tester.view.devicePixelRatio = 1;
      tester.view.physicalSize = const Size(320, 600);
      addTearDown(tester.view.reset);
      final room = Room();
      // ignore: invalid_use_of_internal_member
      final remote = await RemoteParticipant.createFromInfo(
        room: room,
        info: lk.ParticipantInfo(sid: 'sid-1', identity: 'one', name: 'One'),
      );
      final state = AppState(ApiClient());
      addTearDown(state.dispose);
      await tester.pumpWidget(
        MaterialApp(
          home: MediaQuery(
            data: MediaQueryData(
              size: const Size(320, 600),
              textScaler: TextScaler.linear(scale),
            ),
            child: Scaffold(
              body: WorkspaceVoiceParticipantRoom(
                state: state,
                room: room,
                participants: [remote.participant],
                screens: const [],
                onScreenSelected: (_) {},
              ),
            ),
          ),
        ),
      );
      await tester.pumpAndSettle();
      final first = tester.getRect(
        find.byKey(const ValueKey('voice-participant-card:self')),
      );
      final second = tester.getRect(
        find.byKey(const ValueKey('voice-participant-card:sid-1')),
      );
      if (scale == 2) {
        expect(first.width, greaterThanOrEqualTo(260));
        expect(second.top, greaterThanOrEqualTo(first.bottom));
        final other = find.byKey(
          const ValueKey('voice-participant-card:sid-1'),
        );
        await tester.ensureVisible(other);
        await tester.pumpAndSettle();
        expect(other.hitTestable(), findsOneWidget);
      } else {
        expect(first.left, second.left);
        expect(second.top, greaterThanOrEqualTo(first.bottom));
      }
      expect(tester.takeException(), isNull);
      await tester.pumpWidget(const SizedBox.shrink());
      await tester.runAsync(room.dispose);
    });
  }
}
