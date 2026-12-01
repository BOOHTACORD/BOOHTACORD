import 'dart:convert';
import 'dart:io';

import 'package:flutter_test/flutter_test.dart';
import 'package:flutter/services.dart';
import 'package:shared_preferences/shared_preferences.dart';
import 'package:boohtacord_desktop/src/features/voice/lifecycle/controller.dart';
import 'package:boohtacord_desktop/src/models.dart';

import 'api.dart';
import 'fakes.dart';

void main() {
  TestWidgetsFlutterBinding.ensureInitialized();
  final corpus = jsonDecode(
    File('../../tools/qa/voice_attempt/corpus.json').readAsStringSync(),
  ) as Map<String, dynamic>;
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
  for (final sequence
      in (corpus['cases'] as List).cast<Map<String, dynamic>>()) {
    test('${sequence['id']} preserves the shared attempt contract', () async {
      expect(corpus['version'], 1);
      final h = VoiceHarness();
      addTearDown(h.dispose);
      h.room.localParticipant.capture.complete();
      final joining = h.owner.joinVoice(
        channel,
        listenerOnly: sequence['listen'] as bool,
      );
      // The public admission sets its busy flag before waiting for the API.
      // This checkpoint drains the initial Future without wall-clock delay.
      await Future<void>.delayed(Duration.zero);
      expect(h.api.requestedVoiceTransfers, hasLength(1));
      void supplyCredential() => h.api.credential.complete((
        'corpus-lease',
        VoiceCredential(
          url: 'wss://corpus.invalid',
          token: 'synthetic-only',
          microphoneAllowed: sequence['microphoneAllowed'] as bool,
        ),
      ));
      if (sequence['pause'] == 'connect') {
        supplyCredential();
        await h.room.connectStarted.future;
      }
      final cancellation = <Future<void>>[];
      final boundary = sequence['boundary'];
      if (boundary == 'kick') {
        cancellation.add(
          h.owner.dispatchVoiceRevocation({
            'lease_id': 'corpus-lease',
            'reason': 'KICK',
          }),
        );
      } else if (boundary != 'none') {
        if (boundary == 'logout') h.scope.close();
        if (boundary == 'account-switch') h.scope.begin();
        cancellation.add(h.owner.leaveVoice());
        if (boundary == 'leave-twice') cancellation.add(h.owner.leaveVoice());
      }
      if (sequence['pause'] == 'credential') supplyCredential();
      h.room.connecting.complete();
      await Future.wait([joining, ...cancellation]);
      final ready = sequence['outcome'] == 'ready';
      expect(h.created, sequence['rooms']);
      expect(h.room.localParticipant.enabled, isNot(contains(true)));
      expect(h.owner.room != null, ready, reason: h.error);
      expect(h.owner.pendingRoom, isNull);
      expect(h.owner.voiceAdmissionPending, isFalse);
      if (ready) {
        expect(h.owner.leaseId, 'corpus-lease');
        expect(h.owner.voicePhase, VoicePhase.listener);
        await h.owner.leaveVoice();
      } else {
        final revoked = sequence['outcome'] == 'revoked';
        expect(
          h.owner.voicePhase,
          revoked ? VoicePhase.error : VoicePhase.idle,
        );
        expect(
          h.owner.disconnect.notice?.reason,
          revoked ? 'KICK' : 'VOLUNTARY_LEAVE',
        );
        if (sequence['rooms'] == 1) expect(h.room.disconnected, greaterThan(0));
      }
    });
  }
}
