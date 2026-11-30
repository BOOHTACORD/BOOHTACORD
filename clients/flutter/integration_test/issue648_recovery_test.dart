import 'package:flutter/foundation.dart';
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
    final oldLease = run.app.voice.leaseId;
    await run.capture('native-before-outage');
    for (final role in ['api', 'sfu']) {
      await run.real(() => run.control('stop', role));
    }
    final elapsed = Stopwatch()..start();
    while (elapsed.elapsed < const Duration(seconds: 120)) {
      await run.real(() => Future<void>.delayed(const Duration(seconds: 1)));
      await tester.pump();
    }
    elapsed.stop();
    expect(elapsed.elapsed.inSeconds, greaterThanOrEqualTo(120));
    expect(run.app.voice.voiceRecoveryActive, isTrue);
    await run.capture('native-recovering', settle: false);
    for (final role in ['sfu', 'api']) {
      await run.real(() => run.control('start', role));
    }
    await run.waitRecovered();
    expect(run.app.voice.leaseId, isNot(oldLease));
    expect(run.app.voice.voiceRecoveryActive, isFalse);
    expect(run.app.voice.microphoneMuted, isTrue);
    await run.capture('native-recovered');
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
      'new_lease': true,
      'listener_preserved': true,
      'no_late_rejoin_after_leave': true,
      'microphone_capture': false,
      'human_audibility': 'NOT_RUN',
    });
    binding.reportData = run.report;
    debugPrint('ISSUE648_NATIVE_RECOVERY_PASS');
  }, timeout: const Timeout(Duration(minutes: 8)));
}
