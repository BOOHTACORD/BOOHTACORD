import 'support/voice_attempt_fixture.dart';
import 'dart:async';

import 'package:boohtacord_desktop/src/features/voice/lifecycle/controller.dart';
import 'package:boohtacord_desktop/src/features/voice/recovery_telemetry/state.dart';
import 'package:boohtacord_desktop/src/models.dart';
import 'package:flutter/services.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:livekit_client/livekit_client.dart';
import 'package:shared_preferences/shared_preferences.dart';

import 'voice_scope/api.dart';
import 'voice_scope/fakes.dart';

void main() {
  TestWidgetsFlutterBinding.ensureInitialized();
  testWidgets('lost release response cannot block recovery forever', (
    tester,
  ) async {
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
    final release = Completer<void>();
    final records = <Map<String, Object>>[];
    harness.owner.voiceRecoveryTelemetry = VoiceRecoveryTelemetry(
      report: records.add,
    );
    addTearDown(() async {
      if (!release.isCompleted) release.complete();
      await harness.dispose();
      messenger.setMockMethodCallHandler(native, null);
      messenger.setMockMethodCallHandler(audio, null);
    });
    harness.owner.voiceAttemptFixture.room = harness.room;
    harness.owner.voiceAttemptFixture.leaseId = 'old-lease';
    harness.owner.voiceAttemptFixture.voiceChannel = channel;
    harness.owner.voiceAttemptFixture.voicePhase = VoicePhase.listener;
    harness.api.onRelease = (_) => release.future;
    unawaited(
      harness.owner.handleUnexpectedVoiceDisconnect(
        harness.room,
        RoomDisconnectedEvent(
          reason: DisconnectReason.reconnectAttemptsExceeded,
        ),
      ),
    );
    await tester.pump(const Duration(seconds: 1));
    await tester.pump(const Duration(seconds: 60));
    expect(harness.owner.voicePhase, VoicePhase.reconnecting);
    expect(harness.owner.voiceRecoveryActive, isTrue);
    harness.owner.cancelVoiceRecovery();
    expect(
      records.map((r) => r['event']),
      containsAllInOrder(['start', 'retry', 'cancel']),
    );
    release.complete();
    await tester.pump();
  });

  testWidgets('server kick is reported as terminal recovery, not user cancel', (
    tester,
  ) async {
    SharedPreferences.setMockInitialValues({});
    final harness = VoiceHarness(
      account: const SessionUser(accountId: 'account-1', role: 'MEMBER'),
    );
    addTearDown(harness.dispose);
    final records = <Map<String, Object>>[];
    harness.owner.voiceRecoveryTelemetry = VoiceRecoveryTelemetry(
      report: records.add,
    );
    harness.owner.voiceAttemptFixture.disconnect.bind('old-lease', channel.id);
    harness.owner.recoverVoiceChannel(
      channel,
      previousLease: 'old-lease',
      listen: true,
      restoreDeafen: false,
    );
    await harness.owner.dispatchVoiceRevocation({
      'lease_id': 'old-lease',
      'reason': 'KICK',
    });
    await tester.pump();
    expect(records.map((r) => r['event']), ['start', 'terminal']);
    expect(records.last['reason'], 'access');
  });
}
