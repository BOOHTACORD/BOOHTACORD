import 'dart:async';
import 'dart:convert';
import 'dart:io';

import 'package:flutter/services.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:livekit_client/livekit_client.dart';
import 'package:shared_preferences/shared_preferences.dart';
import 'package:boohtacord_desktop/src/core/session/scope.dart';
import 'package:boohtacord_desktop/src/features/audio/devices/controller.dart';
import 'package:boohtacord_desktop/src/features/screen/capture/driver.dart';
import 'package:boohtacord_desktop/src/features/screen/lifecycle/controller.dart';
import 'package:boohtacord_desktop/src/features/voice/lifecycle/controller.dart';
import 'package:boohtacord_desktop/src/models.dart';
import 'package:boohtacord_desktop/src/services/api_client.dart';

import 'api.dart' show channel;
import 'pending_room_fake.dart';

class QueuedAdmissionApi extends ApiClient {
  final responses = List.generate(
    2,
    (_) => Completer<(String, VoiceCredential)>(),
  );
  final requested = List.generate(2, (_) => Completer<void>());
  final releases = <String>[];
  int count = 0;
  @override
  Future<(String, VoiceCredential)> voiceCredential(
    String channelId, {
    bool transfer = false,
    String? intentId,
  }) {
    final index = count++;
    requested[index].complete();
    return responses[index].future;
  }

  @override
  Future<void> releaseVoice(String leaseId) async {
    releases.add(leaseId);
  }
}

class ObservedScreenDriver implements ScreenShareDriver {
  final stopped = <Room>[];
  @override
  Future<void> stop(Room room) async {
    stopped.add(room);
  }

  @override
  Future<void> disableBackground() async {}
  @override
  dynamic noSuchMethod(Invocation invocation) => super.noSuchMethod(invocation);
}

void main() {
  TestWidgetsFlutterBinding.ensureInitialized();
  const audioChannel = MethodChannel('boohtacord/audio_devices');
  setUp(() {
    SharedPreferences.setMockInitialValues({});
    TestDefaultBinaryMessengerBinding.instance.defaultBinaryMessenger
        .setMockMethodCallHandler(audioChannel, (_) async => null);
  });
  tearDown(() {
    TestDefaultBinaryMessengerBinding.instance.defaultBinaryMessenger
        .setMockMethodCallHandler(audioChannel, null);
  });
  final corpus = jsonDecode(
    File('../../tools/qa/voice_attempt/corpus.json').readAsStringSync(),
  ) as Map<String, dynamic>;
  for (final sequence
      in (corpus['interleavings'] as List).cast<Map<String, dynamic>>()) {
    final pause = sequence['pause'] as String;
    final invariants = sequence['invariants'] as Map<String, dynamic>;
    test(
      '${sequence['id']} cannot alter the successor Room, ACL or screen',
      () async {
        final api = QueuedAdmissionApi();
        final scope = SessionScope();
        final oldRoom = PendingVoiceRoom();
        final nextRoom = PendingVoiceRoom();
        nextRoom.connecting.complete();
        oldRoom.localParticipant.capture.complete();
        nextRoom.localParticipant.capture.complete();
        late VoiceController owner;
        final audio = AudioDeviceController(
          readRoom: () => owner.room,
          loader: () async => [],
          nativeBootstrap: () async {},
        );
        final driver = ObservedScreenDriver();
        final screen = ScreenShareController(
          api,
          scope,
          readRoom: () => owner.room,
          voiceReady: () => true,
          driver: driver,
        );
        var rooms = 0;
        owner = VoiceController(
          api,
          scope,
          audio,
          screen,
          readUser: () => null,
          reportError: (_) {},
          formatError: (e) => e.toString(),
          roomFactory: (options) {
            final room = pause == 'credential' || rooms++ > 0
                ? nextRoom
                : oldRoom;
            room.roomOptions = options;
            return room;
          },
        );
        Future<void>? joining;
        addTearDown(() async {
          if (!oldRoom.connecting.isCompleted) oldRoom.connecting.complete();
          if (!api.responses[0].isCompleted)
            api.responses[0].complete((
              'old',
              const VoiceCredential(
                url: 'wss://race.invalid',
                token: 'synthetic-only',
              ),
            ));
          await joining;
          await owner.leaveVoice();
          owner.dispose();
          screen.dispose();
          audio.dispose();
          await oldRoom.events.dispose();
          await nextRoom.events.dispose();
        });
        joining = owner.joinVoice(channel, listenerOnly: true);
        await api.requested[0].future;
        if (pause == 'connect') {
          api.responses[0].complete((
            'old',
            const VoiceCredential(
              url: 'wss://race.invalid',
              token: 'synthetic-only',
            ),
          ));
          await oldRoom.connectStarted.future;
        }
        await owner.leaveVoice();
        final nextJoin = owner.joinVoice(channel, listenerOnly: true);
        await api.requested[1].future;
        api.responses[1].complete((
          'next',
          const VoiceCredential(
            url: 'wss://race.invalid',
            token: 'synthetic-only',
            microphoneAllowed: false,
          ),
        ));
        await nextJoin;
        expect(owner.room, same(nextRoom));
        expect(owner.leaseId, 'next');
        expect(owner.microphoneAllowed, isFalse);
        screen.phase = ScreenSharePhase.sharing;
        final screenRevision = screen.revision;
        driver.stopped.clear();
        if (pause == 'credential') {
          api.responses[0].complete((
            'old',
            const VoiceCredential(
              url: 'wss://race.invalid',
              token: 'synthetic-only',
            ),
          ));
        } else {
          oldRoom.connecting.complete();
        }
        await joining;
        expect(
          {
            'room': owner.room,
            'lease': owner.leaseId,
            'phase': owner.voicePhase,
            'microphoneAllowed': owner.microphoneAllowed,
            'lastFailure': owner.lastVoiceAdmissionFailure,
            'screen': screen.phase,
            'screenRevision': screen.revision,
            'screenStops': driver.stopped,
            'nextDisconnects': nextRoom.disconnected,
            'nextLeaseReleased': api.releases.contains('next'),
          },
          {
            'room': nextRoom,
            'lease': 'next',
            'phase': VoicePhase.listener,
            'microphoneAllowed': false,
            'lastFailure': null,
            'screen': ScreenSharePhase.sharing,
            'screenRevision': screenRevision,
            'screenStops': <Room>[],
            'nextDisconnects': invariants['successorDisconnects'],
            'nextLeaseReleased': invariants['successorLeaseReleased'],
          },
        );
        expect(
          identical(owner.room, nextRoom),
          invariants['successorRoomRetained'],
        );
        expect(api.releases.contains('old'), invariants['oldLeaseReleased']);
        expect(
          nextRoom.localParticipant.enabled.contains(true),
          invariants['microphonePublished'],
        );
      },
    );
  }
}
