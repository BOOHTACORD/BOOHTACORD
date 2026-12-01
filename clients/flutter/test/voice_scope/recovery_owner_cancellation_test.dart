import 'dart:async';
import 'dart:convert';
import 'dart:io';

import 'package:flutter/services.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:shared_preferences/shared_preferences.dart';
import 'package:boohtacord_desktop/src/features/voice/lifecycle/controller.dart';
import 'package:boohtacord_desktop/src/models.dart';

import 'api.dart' show channel;
import 'fakes.dart';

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
      in (corpus['recovery_cancellations'] as List)
          .cast<Map<String, dynamic>>()) {
    testWidgets('${sequence['id']} keeps late release completion cancelled', (
      tester,
    ) async {
      final h = VoiceHarness(
        account: const SessionUser(accountId: 'corpus-account', role: 'MEMBER'),
      );
      final gate = Completer<void>();
      final releases = <String>[];
      h.api.onRelease = (id) async {
        releases.add(id);
        await gate.future;
      };
      addTearDown(() async {
        if (!gate.isCompleted) gate.complete();
        await h.dispose();
      });
      final before = h.api.requestedVoiceTransfers.length;
      h.owner.recoverVoiceChannel(
        channel,
        previousLease: 'recovery-lease',
        listen: true,
        restoreDeafen: false,
      );
      expect(h.owner.voiceRecoveryActive, isTrue);
      await tester.pump(const Duration(seconds: 1));
      expect(releases, ['recovery-lease']);
      if (sequence['boundary'] == 'account-switch') h.scope.begin();
      await h.owner.leaveVoice();
      gate.complete();
      await tester.pump();
      await tester.pump(const Duration(minutes: 5));
      expect(
        h.api.requestedVoiceTransfers.length - before,
        sequence['newAdmissions'],
      );
      expect(h.owner.voiceRecoveryActive, sequence['recovering']);
      expect(h.owner.voicePhase, VoicePhase.idle);
      expect(h.owner.room, isNull);
      expect(h.owner.pendingRoom, isNull);
      expect(h.owner.voiceChannel, isNull);
      expect(releases, ['recovery-lease']);
    });
  }
}
