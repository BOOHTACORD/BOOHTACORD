import 'dart:async';
import 'dart:convert';

import 'package:boohtacord_desktop/src/features/voice/lifecycle/controller.dart';
import 'package:boohtacord_desktop/src/models.dart';
import 'package:flutter/services.dart';
import 'package:flutter_secure_storage/flutter_secure_storage.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:http/http.dart' as http;
import 'package:http/testing.dart';
import 'package:livekit_client/livekit_client.dart';
import 'package:shared_preferences/shared_preferences.dart';

import 'support/voice_attempt_fixture.dart';
import 'voice_scope/api.dart';
import 'voice_scope/fakes.dart';

const newLease = '23900000-0000-4000-8000-000000000001';

Future<void> until(bool Function() ready) async {
  for (var i = 0; i < 300 && !ready(); i++) {
    await Future<void>.delayed(const Duration(milliseconds: 10));
  }
  expect(ready(), isTrue);
}

void main() {
  TestWidgetsFlutterBinding.ensureInitialized();
  const native = MethodChannel('FlutterWebRTC.Method');
  const audio = MethodChannel('boohtacord/audio_devices');
  setUp(() {
    SharedPreferences.setMockInitialValues({});
    FlutterSecureStorage.setMockInitialValues({});
    for (final channel in [native, audio]) {
      TestDefaultBinaryMessengerBinding.instance.defaultBinaryMessenger
          .setMockMethodCallHandler(channel, (_) async => null);
    }
  });
  tearDown(() {
    for (final channel in [native, audio]) {
      TestDefaultBinaryMessengerBinding.instance.defaultBinaryMessenger
          .setMockMethodCallHandler(channel, null);
    }
  });

  for (final outcome in ['acknowledged', 'rejected', 'leave']) {
    test('deafened recovery waits for the lease update: $outcome', () async {
      final requested = Completer<http.Request>();
      final response = Completer<http.Response>();
      final client = MockClient((request) async {
        requested.complete(request);
        return response.future;
      });
      addTearDown(client.close);
      final harness = VoiceHarness(
        account: const SessionUser(accountId: 'account-1', role: 'MEMBER'),
        api: DelayedVoiceApi(client: client),
      );
      addTearDown(harness.dispose);
      final owner = harness.owner;
      owner.voiceAttemptFixture.room = harness.room;
      owner.voiceAttemptFixture.leaseId = 'old-lease';
      owner.voiceAttemptFixture.voiceChannel = channel;
      owner.voiceAttemptFixture.voicePhase = VoicePhase.listener;
      owner.listenerOnly = true;
      owner.microphoneMuted = true;
      owner.deafened = true;
      await owner.handleUnexpectedVoiceDisconnect(
        harness.room,
        RoomDisconnectedEvent(
          reason: DisconnectReason.reconnectAttemptsExceeded,
        ),
      );
      await until(() => harness.api.requestedVoiceTransfers.isNotEmpty);
      harness.api.credential.complete((newLease, credential));
      await until(() => harness.room.connectCalled);
      expect(owner.deafened && owner.microphoneMuted, isTrue);
      harness.room.connecting.complete();

      final request = await requested.future.timeout(
        const Duration(seconds: 5),
      );
      expect(request.method, 'PUT');
      expect(request.url.path, '/api/v1/voice/leases/$newLease/deafen/v1');
      expect(jsonDecode(request.body), {'deafened': true});
      expect(owner.voiceRecoveryActive, isTrue);
      expect(owner.voicePhase, isNot(VoicePhase.listener));
      expect(owner.microphoneMuted && owner.deafened, isTrue);

      final leaving = outcome == 'leave' ? owner.leaveVoice() : null;
      if (leaving != null) {
        expect(owner.voiceRecoveryActive, isFalse);
        expect(owner.room, isNull);
      }
      response.complete(http.Response('', outcome == 'rejected' ? 503 : 204));
      if (outcome == 'acknowledged') {
        await until(() => !owner.voiceRecoveryActive);
        expect(owner.voicePhase, VoicePhase.listener);
        expect(owner.deafened && owner.microphoneMuted, isTrue);
      } else if (outcome == 'rejected') {
        await until(() => owner.voicePhase == VoicePhase.reconnecting);
        expect(owner.voiceRecoveryActive, isTrue);
        expect(owner.room, isNull);
        await owner.leaveVoice();
      } else {
        await leaving!.timeout(const Duration(seconds: 5));
        expect(owner.voiceRecoveryActive, isFalse);
        expect(owner.voicePhase, VoicePhase.idle);
        expect(owner.room, isNull);
      }
      owner.soundObserver?.pause();
      owner.stopVoiceConnectionStatsPolling();
    });
  }
}
