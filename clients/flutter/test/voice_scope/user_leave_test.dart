import 'package:boohtacord_desktop/src/models.dart';
import 'package:boohtacord_desktop/src/features/voice/lifecycle/controller.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:livekit_client/livekit_client.dart' as lk;

import '../support/voice_attempt_fixture.dart';
import 'user_leave_fixture.dart';

void main() {
  TestWidgetsFlutterBinding.ensureInitialized();
  late LeaveFixture f;
  setUp(() => f = LeaveFixture());
  tearDown(() => f.dispose());

  for (final phase in [VoicePhase.connected, VoicePhase.listener]) {
    test(
      'explicit $phase departure captures the participant before disconnect',
      () async {
        f.state.voiceAttemptFixture.voicePhase = phase;
        await Future.wait([
          f.state.leaveVoiceByUser(),
          f.state.leaveVoiceByUser(),
        ]);
        expect(f.room.disconnected, 1);
        expect(f.releases.single.url.path, '/api/v1/voice/leases/lease');
        expect(f.marked, isTrue);
      },
    );
  }

  test('ordinary cleanup does not assert user departure', () async {
    await f.state.leaveVoice();
    expect(f.unmarked, isTrue);
  });
  test(
    'switching voice channels releases the old lease without intent',
    () async {
      const next = GuildChannel(
        id: 'next',
        name: 'Next',
        kind: ChannelKind.voice,
        admissionClosed: false,
      );
      f.state.topology = const ChannelTopology(
        revision: 1,
        categories: [
          ChannelCategory(id: 'g', name: 'G', channels: [next]),
        ],
      );
      await f.state.enterVoiceChannel(next);
      expect(f.releases.single.url.path, '/api/v1/voice/leases/lease');
      expect(f.unmarked, isTrue);
    },
  );

  test(
    'a click cannot relabel a transport close already in progress',
    () async {
      await Future.wait([
        f.state.voice.leaveVoice(explicit: false),
        f.state.leaveVoiceByUser(),
      ]);
      expect(f.unmarked, isTrue);
    },
  );
  for (final path in [
    'reconnecting',
    'recovery',
    'pending',
    'joining',
    'transport',
    'invalid',
    'changed',
  ]) {
    test('does not confirm an uncertain participant during $path', () async {
      final attempt = f.state.voiceAttemptFixture;
      switch (path) {
        case 'reconnecting':
          attempt.voicePhase = VoicePhase.reconnecting;
        case 'recovery':
          attempt.voiceRecoveryActive = true;
        case 'pending':
          attempt.pendingRoom = f.room;
        case 'joining':
          attempt.voiceAdmissionPending = true;
        case 'transport':
          f.room.connectionState = lk.ConnectionState.reconnecting;
        case 'invalid':
          f.room.participant.sid = '';
      }
      final closing = f.state.leaveVoiceByUser();
      if (path == 'changed') f.room.participant.sid = 'PA_replaced';
      await closing;
      expect(f.unmarked, isTrue);
    });
  }
  test('expired session cannot send leave evidence to its successor', () async {
    final closing = f.state.leaveVoiceByUser();
    f.state.voice.scope.begin();
    await closing;
    expect(f.releases, isEmpty);
  });
}
