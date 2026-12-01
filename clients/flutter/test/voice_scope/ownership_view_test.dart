import 'package:flutter/services.dart';
import 'package:boohtacord_desktop/src/app_state.dart';
import 'package:boohtacord_desktop/src/services/api_client.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:shared_preferences/shared_preferences.dart';
import 'package:boohtacord_desktop/src/features/voice/lifecycle/controller.dart';

import 'fakes.dart';
import 'api.dart' show channel, credential;

void main() {
  TestWidgetsFlutterBinding.ensureInitialized();
  setUp(() {
    SharedPreferences.setMockInitialValues({});
    TestDefaultBinaryMessengerBinding.instance.defaultBinaryMessenger
        .setMockMethodCallHandler(
          const MethodChannel('boohtacord/audio_devices'),
          (_) async => null,
        );
  });
  tearDown(() {
    TestDefaultBinaryMessengerBinding.instance.defaultBinaryMessenger
        .setMockMethodCallHandler(
          const MethodChannel('boohtacord/audio_devices'),
          null,
        );
  });
  test(
    'disposal releases the admitted lease and closes the captured Room',
    () async {
      final h = VoiceHarness();
      final releases = <String>[];
      h.api.onRelease = (id) async {
        releases.add(id);
      };
      h.api.credential.complete(('disposed-lease', credential));
      h.room.connecting.complete();
      await h.owner.joinVoice(channel, listenerOnly: true);
      expect(h.owner.room, same(h.room));
      h.owner.dispose();
      addTearDown(() async {
        h.screen.dispose();
        h.audio.dispose();
        await h.room.events.dispose();
      });
      // Drain cleanup completions without using elapsed sleeps as the race oracle.
      for (var turn = 0; turn < 20 && releases.isEmpty; turn++) {
        await Future<void>.delayed(Duration.zero);
      }
      expect(releases, ['disposed-lease']);
      expect(h.room.disconnected, greaterThan(0));
      expect(h.owner.room, isNull);
      expect(h.owner.pendingRoom, isNull);
      await h.owner.joinVoice(channel, listenerOnly: true);
      expect(h.api.requestedVoiceTransfers, hasLength(1));
    },
  );
  test(
    'public collections cannot install a revocation or released lease',
    () async {
      final h = VoiceHarness();
      addTearDown(h.dispose);
      expect(
        () => h.owner.revokedVoiceLeasesDuringJoin['foreign'] = 'KICK',
        throwsUnsupportedError,
      );
      expect(
        () => h.owner.voiceRecoveryReleasedLeases.add('foreign'),
        throwsUnsupportedError,
      );
    },
  );
  test(
    'terminal view rejects writes while owner commands remain live',
    () async {
      final h = VoiceHarness();
      addTearDown(h.dispose);
      final dynamic view = h.owner.disconnect;
      final attempts = <void Function()>[
        () => view.leaseId = 'foreign',
        () => view.channelId = 'foreign',
        () => view.generation = 42,
        () => view.notice = null,
        () => view.bind('foreign', 'foreign'),
        () => view.server('foreign', 'KICK'),
        () => view.local(),
        () => view.transport(),
        () => view.reset(),
        () => view.clearTransportForRecovery(),
        () => view.selectChannel('foreign'),
      ];
      for (final write in attempts) {
        expect(write, throwsNoSuchMethodError);
      }
      h.api.credential.complete(('owned-terminal-lease', credential));
      h.room.connecting.complete();
      await h.owner.joinVoice(channel, listenerOnly: true);
      expect(view.leaseId, 'owned-terminal-lease');
      expect(view.channelId, channel.id);
      await h.owner.leaveVoice();
      expect(view.notice.source, 'local');
      expect(h.owner.room, isNull);
    },
  );
  for (final field in ['phase', 'channel']) {
    test('AppState facade rejects arbitrary voice $field writes', () {
      final state = AppState(ApiClient());
      addTearDown(state.dispose);
      final dynamic facade = state;
      expect(() {
        if (field == 'phase') {
          facade.voicePhase = VoicePhase.joining;
        } else {
          facade.voiceChannel = null;
        }
      }, throwsNoSuchMethodError);
    });
  }
  final writes = <String, void Function(dynamic)>{
    'phase': (owner) => owner.voicePhase = VoicePhase.joining,
    'channel': (owner) => owner.voiceChannel = null,
    'room': (owner) => owner.room = null,
    'pending room': (owner) => owner.pendingRoom = null,
    'lease': (owner) => owner.leaseId = 'foreign-lease',
    'admission flag': (owner) => owner.voiceAdmissionPending = true,
    'recovery flag': (owner) => owner.voiceRecoveryActive = true,
    'attempt revision': (owner) => owner.operationRevision = 42,
  };
  for (final entry in writes.entries) {
    test('public view rejects arbitrary ${entry.key} writes', () async {
      final h = VoiceHarness();
      addTearDown(h.dispose);
      expect(() => entry.value(h.owner), throwsNoSuchMethodError);
    });
  }
}
