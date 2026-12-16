import 'dart:convert';
import 'dart:io';

import 'package:flutter_test/flutter_test.dart';
import 'package:integration_test/integration_test.dart';
import 'package:flutter_webrtc/flutter_webrtc.dart' as rtc;
import 'package:livekit_client/livekit_client.dart' as lk;
import 'package:boohtacord_desktop/src/features/screen/profile/quality.dart';
import 'package:boohtacord_desktop/src/features/screen/lifecycle/types.dart';
import 'package:boohtacord_desktop/src/features/voice/lifecycle/controller.dart';

import 'r1_native/harness.dart';
import 'r1_native/fixtures.dart';

void main() {
  final binding = IntegrationTestWidgetsFlutterBinding.ensureInitialized();
  testWidgets(
    'issue880 unchanged Flutter controllers on the fixed research profile',
    (tester) async {
      final run = R1Harness(tester, binding);
      final output = Directory(const String.fromEnvironment('QA_880_OUTPUT'));
      expect(output.path, contains('.out'));
      await output.create(recursive: true);
      final rows = <Map<String, Object?>>[];
      Future<void> phase(String name, {int seconds = 0}) async {
        await File('${output.path}/phase.json').writeAsString(
          jsonEncode({
            'phase': name,
            'channel': run.voice.id,
            'seconds': seconds,
          }),
          flush: true,
        );
        if (seconds > 0) {
          await run.real(
            () => Future<void>.delayed(Duration(seconds: seconds)),
          );
          await tester.pump();
        }
      }

      Future<void> control(String action, String role) async {
        final base = Uri.parse(const String.fromEnvironment('QA_CONTROL_URL'));
        expect(base.host, '127.0.0.1');
        final client = HttpClient();
        try {
          final request = await client.postUrl(base.resolve('/$action-$role'));
          request.headers.set(
            'Authorization',
            'Bearer ${const String.fromEnvironment('QA_CONTROL_TOKEN')}',
          );
          final response = await request.close().timeout(
            const Duration(seconds: 45),
          );
          expect(response.statusCode, 204);
          await response.drain<void>();
        } finally {
          client.close(force: true);
        }
      }

      await run.setup();
      addTearDown(() => tester.runAsync(run.cleanup));
      await run.fixtures();
      await run.realPeer(run.peer.leaveVoice);
      await phase('await-receiver');
      for (var attempt = 0; attempt < 120; attempt++) {
        if (File('${output.path}/receiver-ready').existsSync()) break;
        await run.real(() => Future<void>.delayed(const Duration(seconds: 1)));
      }
      expect(File('${output.path}/receiver-ready').existsSync(), isTrue);
      final join = Stopwatch()..start();
      await run.real(() => run.app.joinVoice(run.voice, listenerOnly: true));
      await run.wait(
        () =>
            run.app.voicePhase == VoicePhase.listener &&
            run.app.room?.connectionState == lk.ConnectionState.connected,
      );
      join.stop();
      rows.add({
        'case': 'voice-connect',
        'status': 'PASS',
        'milliseconds': join.elapsedMilliseconds,
        'microphone_capture': false,
        'physical_audio': 'NOT_RUN',
      });
      await run.capture('electron880-flutter-listener');
      await phase('voice', seconds: 40);

      for (final mode in ['window', 'screen']) {
        final sources = await run.real(
          () => rtc.desktopCapturer.getSources(
            types: [
              mode == 'window' ? rtc.SourceType.Window : rtc.SourceType.Screen,
            ],
          ),
        );
        final owned = sources!
            .where(
              (source) =>
                  mode == 'screen' ||
                  source.name.startsWith('Issue880 Synthetic Motion'),
            )
            .toList();
        expect(owned, isNotEmpty);
        await run.real(
          () => run.app.startScreenShare(
            sourceId: owned.first.id,
            quality: const ScreenShareQuality(resolution: 1080, frameRate: 60),
            captureScreenAudio: false,
          ),
        );
        await run.wait(
          () => run.app.screenSharePhase == ScreenSharePhase.sharing,
        );
        await phase(mode, seconds: 60);
        rows.add({
          'case': '$mode-capture',
          'status': 'PUBLISHED',
          'requested_fps': 60,
          'requested_resolution': 1080,
          'capture_audio': false,
          'independent_receiver_required': true,
        });
        await run.real(run.app.stopScreenShare);
        await run.wait(() => run.app.screenSharePhase == ScreenSharePhase.idle);
        await phase('between-captures', seconds: 2);
      }
      for (final role in ['api', 'sfu']) {
        await phase('restart-$role');
        await run.real(() => control('stop', role));
        await run.real(() => Future<void>.delayed(const Duration(seconds: 10)));
        await run.real(() => control('start', role));
        await run.wait(
          () =>
              run.app.voicePhase == VoicePhase.listener &&
              run.app.room?.connectionState == lk.ConnectionState.connected &&
              !run.app.voice.voiceRecoveryActive,
        );
        expect(run.app.voiceChannel?.id, run.voice.id);
        rows.add({
          'case': 'restart-$role',
          'status': 'PASS',
          'same_channel': true,
          'microphone_muted': run.app.voice.microphoneMuted,
        });
      }
      await run.real(run.app.leaveVoice);
      await phase('left', seconds: 10);
      expect(run.app.room, isNull);
      rows.add({
        'case': 'explicit-leave',
        'status': 'PASS',
        'late_rejoin': false,
      });
      await phase('complete');
      binding.reportData = {
        'status': 'COMPLETE',
        'cases': rows,
        'screenshots': run.report['screenshots'],
        'physical_audio': 'NOT_RUN',
        'storage': 'QA memory cookies/preferences; installed production profile untouched',
      };
    },
    timeout: const Timeout(Duration(minutes: 8)),
  );
}
