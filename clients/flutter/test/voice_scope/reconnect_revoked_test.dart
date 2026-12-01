import '../support/voice_attempt_fixture.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:livekit_client/livekit_client.dart';
import 'package:boohtacord_desktop/src/features/voice/room_events/connection.dart';
import 'package:boohtacord_desktop/src/features/voice/lifecycle/controller.dart';

import 'fakes.dart';
import 'reconnect_fakes.dart';

void main() {
  TestWidgetsFlutterBinding.ensureInitialized();

  test('server revocation fences an in-flight room reconnect', () async {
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

    harness.owner.voiceAttemptFixture.disconnect.bind('old-lease', 'voice');
    expect(harness.owner.voiceAttemptFixture.disconnect.server('old-lease', 'KICKED'), isTrue);
    harness.owner
      ..voiceAttemptFixture.voicePhase = VoicePhase.error
      ..listenerOnly = true
      ..pushToTalkPressed = true;
    publication.finished.complete();
    await Future<void>.delayed(const Duration(milliseconds: 20));

    expect(harness.owner.listenerOnly, isTrue);
    expect(harness.owner.voicePhase, VoicePhase.error);
    expect(room.localParticipant.enabled, isEmpty);
  });
}
