import '../support/voice_attempt_fixture.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:livekit_client/livekit_client.dart';
import 'package:boohtacord_desktop/src/features/voice/room_events/connection.dart';
import 'package:boohtacord_desktop/src/features/voice/lifecycle/controller.dart';

import 'fakes.dart';
import 'reconnect_fakes.dart';

void main() {
  TestWidgetsFlutterBinding.ensureInitialized();

  test(
    'old reconnect cannot enable microphone in a replacement room',
    () async {
      final harness = VoiceHarness();
      final publication = DelayedPublication();
      final oldRoom = RoomWithDelayedSubscription(
        RemoteWithDelayedSubscription(publication),
      );
      final listener = oldRoom.createListener();
      addTearDown(() async {
        if (!publication.finished.isCompleted) publication.finished.complete();
        await listener.dispose();
        await oldRoom.events.dispose();
        await harness.dispose();
      });

      harness.owner
        ..voiceAttemptFixture.room = oldRoom
        ..voiceAttemptFixture.voicePhase = VoicePhase.reconnecting
        ..audioActivationMode = AudioActivationMode.ptt;
      harness.owner.bindConnection(
        oldRoom,
        listener,
        () => identical(harness.owner.room, oldRoom),
      );
      oldRoom.emitEvent(const RoomReconnectedEvent());
      await publication.started.future.timeout(const Duration(seconds: 2));

      harness.owner.voiceAttemptFixture.operationRevision++;
      harness.owner
        ..voiceAttemptFixture.room = harness.room
        ..voiceAttemptFixture.voicePhase = VoicePhase.listener
        ..listenerOnly = true
        ..pushToTalkPressed = true;
      publication.finished.complete();
      await Future<void>.delayed(const Duration(milliseconds: 20));

      expect(harness.owner.listenerOnly, isTrue);
      expect(harness.owner.voicePhase, VoicePhase.listener);
      expect(harness.room.localParticipant.enabled, isEmpty);
    },
  );
}
