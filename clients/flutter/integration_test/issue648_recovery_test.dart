import 'package:flutter/foundation.dart';
import 'package:livekit_client/livekit_client.dart' as lk;
import 'package:flutter_test/flutter_test.dart';
import 'package:integration_test/integration_test.dart';
import 'package:boohtacord_desktop/src/features/voice/lifecycle/controller.dart';
import 'package:boohtacord_desktop/src/core/http/api_failure.dart';

import 'r1_native/harness.dart';
import 'r1_native/fixtures.dart';
import 'voice_recovery/outage.dart';
import 'voice_recovery/observe.dart';

void main() {
  final binding = IntegrationTestWidgetsFlutterBinding.ensureInitialized();
  testWidgets('native same-channel recovery after a real two-minute outage', (
    tester,
  ) async {
    const configuredRoles = String.fromEnvironment(
      'QA_OUTAGE_ROLES',
      defaultValue: 'api,sfu',
    );
    expect({'api', 'sfu', 'api,sfu'}, contains(configuredRoles));
    final roles = configuredRoles.split(',');
    final losesMedia = roles.contains('sfu');
    final run = R1Harness(tester, binding, voiceRoomFactory: observeVoiceRoom);
    await run.setup();
    addTearDown(() => tester.runAsync(run.cleanup));
    try {
      await run.fixtures();
    } catch (_) {
      final failure = run.peer.voice.lastVoiceAdmissionFailure;
      debugPrint(
        'ISSUE648_SETUP_FAILURE phase=${run.peer.voicePhase.name} kind=${failure.runtimeType}',
      );
      if (failure is ApiFailure) {
        debugPrint('ISSUE648_SETUP_HTTP=${failure.status}');
      }
      rethrow;
    }
    await run.real(() => run.app.joinVoice(run.voice, listenerOnly: true));
    await run.wait(
      () => run.app.room != null && run.app.voicePhase == VoicePhase.listener,
    );
    await run.waitRecovered();
    await run.real(run.app.toggleDeafen);
    expect(run.app.deafened && run.app.microphoneMuted, isTrue);
    final oldLease = run.app.voice.leaseId;
    final oldRoom = run.app.room, oldPeerRoom = run.peer.room;
    await run.capture('native-before-outage');
    for (final role in roles) {
      await run.real(() => run.control('stop', role));
    }
    final elapsed = Stopwatch()..start();
    while (elapsed.elapsed < const Duration(seconds: 120)) {
      await run.real(() => Future<void>.delayed(const Duration(seconds: 1)));
      await tester.pump();
      if (!losesMedia) {
        expect(identical(run.app.room, oldRoom), isTrue);
        expect(identical(run.peer.room, oldPeerRoom), isTrue);
        expect(run.app.room!.connectionState, lk.ConnectionState.connected);
        expect(run.peer.room!.connectionState, lk.ConnectionState.connected);
        expect(run.app.voice.leaseId, oldLease);
        expect(run.app.voice.voiceRecoveryActive, isFalse);
        expect(run.app.deafened && run.app.microphoneMuted, isTrue);
      }
    }
    elapsed.stop();
    expect(elapsed.elapsed.inSeconds, greaterThanOrEqualTo(120));
    expect(run.app.voice.voiceRecoveryActive, losesMedia);
    await run.capture(
      losesMedia ? 'native-recovering' : 'native-api-outage-media-connected',
      settle: false,
    );
    for (final role in roles.reversed) {
      await run.real(() => run.control('start', role));
    }
    await run.waitRecovered(expectedDeafen: true);
    expect(run.app.voice.leaseId, losesMedia ? isNot(oldLease) : oldLease);
    final sameRoom =
        identical(run.app.room, oldRoom) &&
        identical(run.peer.room, oldPeerRoom);
    expect(sameRoom, !losesMedia);
    expect(run.app.voice.voiceRecoveryActive, isFalse);
    expect(run.app.voice.microphoneMuted, isTrue);
    await run.capture('native-recovered');
    await run.real(run.app.toggleDeafen);
    expect(run.app.deafened, isFalse);
    expect(run.app.microphoneMuted, isTrue);
    final newLease = run.app.voice.leaseId != oldLease;
    await run.real(run.app.leaveVoice);
    await run.wait(
      () => run.app.room == null && run.app.voicePhase == VoicePhase.idle,
    );
    await run.capture('native-left');
    await run.real(() => Future<void>.delayed(const Duration(seconds: 10)));
    expect(run.app.room, isNull);
    expect(run.app.voice.voiceRecoveryActive, isFalse);
    run.report.addAll({
      'status': 'PASS',
      'observed_outage_seconds': elapsed.elapsed.inSeconds,
      'original_channel': true,
      'outage_roles': roles,
      'new_lease': newLease,
      'same_room': sameRoom,
      'listener_preserved': true,
      'deafen_preserved': true,
      'mute_after_undeafen': true,
      'no_late_rejoin_after_leave': true,
      'microphone_capture': false,
      'human_audibility': 'NOT_RUN',
    });
    binding.reportData = run.report;
    debugPrint('ISSUE648_NATIVE_RECOVERY_PASS');
  }, timeout: const Timeout(Duration(minutes: 8)));
}
