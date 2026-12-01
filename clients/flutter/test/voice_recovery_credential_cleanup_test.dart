import 'support/voice_attempt_fixture.dart';
import 'package:boohtacord_desktop/src/features/voice/leases/credential_failure.dart';
import 'package:boohtacord_desktop/src/features/voice/lifecycle/controller.dart';
import 'package:boohtacord_desktop/src/models.dart';
import 'package:flutter/services.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:livekit_client/livekit_client.dart';
import 'package:shared_preferences/shared_preferences.dart';

import 'voice_scope/api.dart';
import 'voice_scope/fakes.dart';

void main() {
  TestWidgetsFlutterBinding.ensureInitialized();
  testWidgets(
    'recovery releases a failed credential lease before a new admission',
    (tester) async {
      SharedPreferences.setMockInitialValues({});
      const native = MethodChannel('FlutterWebRTC.Method');
      const audio = MethodChannel('boohtacord/audio_devices');
      final messenger =
          TestDefaultBinaryMessengerBinding.instance.defaultBinaryMessenger;
      messenger.setMockMethodCallHandler(native, (_) async => null);
      messenger.setMockMethodCallHandler(audio, (_) async => null);
      final harness = VoiceHarness(
        account: const SessionUser(accountId: 'account-1', role: 'MEMBER'),
      );
      addTearDown(() async {
        await harness.dispose();
        messenger.setMockMethodCallHandler(native, null);
        messenger.setMockMethodCallHandler(audio, null);
      });
      harness.owner.voiceAttemptFixture.room = harness.room;
      harness.owner.voiceAttemptFixture.leaseId = 'old-lease';
      harness.owner.voiceAttemptFixture.voiceChannel = channel;
      harness.owner.voiceAttemptFixture.voicePhase = VoicePhase.listener;
      final releases = <String>[];
      var cleanupFails = true;
      harness.api.onRelease = (lease) async {
        releases.add(lease);
        if (lease == 'new-lease' && cleanupFails) {
          throw const ApiFailure('unavailable', status: 503);
        }
        await harness.owner.dispatchVoiceRevocation({
          'lease_id': lease,
          'reason': 'VOLUNTARY_LEAVE',
        });
      };
      await harness.owner.handleUnexpectedVoiceDisconnect(
        harness.room,
        RoomDisconnectedEvent(
          reason: DisconnectReason.reconnectAttemptsExceeded,
        ),
      );
      await tester.pump(const Duration(seconds: 1));
      harness.api.credential.completeError(
        const VoiceCredentialFailure(
          'new-lease',
          ApiFailure('down', status: 503),
        ),
      );
      for (var i = 0; i < 5; i++) {
        await tester.pump(const Duration(milliseconds: 100));
      }
      expect(releases.where((id) => id == 'new-lease').length, 1);
      expect(harness.api.requestedVoiceTransfers, [false]);
      expect(harness.owner.voiceRecoveryActive, isTrue);
      cleanupFails = false;
      await tester.pump(const Duration(seconds: 2));
      for (var i = 0; i < 5; i++) {
        await tester.pump(const Duration(milliseconds: 100));
      }
      expect(
        releases.where((id) => id == 'new-lease').length,
        greaterThanOrEqualTo(2),
      );
      expect(
        harness.api.requestedVoiceTransfers.every((transfer) => !transfer),
        isTrue,
      );
      harness.owner.cancelVoiceRecovery();
    },
  );
}
