import '../support/voice_attempt_fixture.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:livekit_client/livekit_client.dart';
import 'package:boohtacord_desktop/src/features/voice/room_events/connection.dart';
import 'package:boohtacord_desktop/src/features/voice/lifecycle/controller.dart';

import 'fakes.dart';
import 'reconnect_fakes.dart';

void main() {
  TestWidgetsFlutterBinding.ensureInitialized();

  test('an older reconnected callback cannot end a later reconnect', () async {
    final harness = VoiceHarness();
    final publication = DelayedPublication();
    final room = RoomWithDelayedSubscription(
      RemoteWithDelayedSubscription(publication),
    );
    final listener = room.createListener();
    addTearDown(() async {
      if (!publication.finished.isCompleted) publication.finished.complete();
      await listener.dispose();
      await room.events.dispose();
      await harness.dispose();
    });
    harness.owner
      ..voiceAttemptFixture.room = room
      ..voiceAttemptFixture.voicePhase = VoicePhase.reconnecting
      ..audioActivationMode = AudioActivationMode.ptt;
    harness.owner.bindConnection(room, listener, () => true);
    room.emitEvent(const RoomReconnectedEvent());
    await publication.started.future.timeout(const Duration(seconds: 2));

    room.emitEvent(const RoomReconnectingEvent());
    await Future<void>.delayed(Duration.zero);
    expect(harness.owner.voicePhase, VoicePhase.reconnecting);
    harness.owner
      ..listenerOnly = true
      ..pushToTalkPressed = true;
    publication.finished.complete();
    await Future<void>.delayed(const Duration(milliseconds: 20));

    expect(harness.owner.voicePhase, VoicePhase.reconnecting);
    expect(harness.owner.listenerOnly, isTrue);
    expect(room.localParticipant.enabled, isEmpty);
  });
}
