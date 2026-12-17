import 'dart:io';

import 'package:flutter_test/flutter_test.dart';
import 'package:livekit_client/livekit_client.dart' as lk;
import 'package:boohtacord_desktop/src/features/voice/lifecycle/types.dart';

import '../r1_native/harness.dart';

extension NativeVoiceOutage on R1Harness {
  Future<void> control(String action, String role) async {
    expect({'stop', 'start'}.contains(action), isTrue);
    expect({'api', 'sfu'}.contains(role), isTrue);
    final base = Uri.parse(const String.fromEnvironment('QA_CONTROL_URL'));
    expect(base.scheme, 'http');
    expect(base.host, '127.0.0.1');
    expect(base.path, '');
    final client = HttpClient();
    try {
      final request = await client.postUrl(
        base.replace(path: '/$action-$role'),
      );
      request.headers.set(
        'Authorization',
        'Bearer ${const String.fromEnvironment('QA_CONTROL_TOKEN')}',
      );
      final response = await request.close().timeout(
        const Duration(seconds: 30),
      );
      expect(response.statusCode, 204);
      await response.drain<void>();
    } finally {
      client.close(force: true);
    }
  }

  Future<void> waitRecovered({bool expectedDeafen = false}) async {
    bool recovered() =>
        fresh &&
        app.room != null &&
        peer.room != null &&
        app.room!.connectionState == lk.ConnectionState.connected &&
        peer.room!.connectionState == lk.ConnectionState.connected &&
        app.room!.remoteParticipants.length == 1 &&
        peer.room!.remoteParticipants.length == 1 &&
        app.voicePhase == VoicePhase.listener &&
        peer.voicePhase == VoicePhase.listener &&
        app.voiceChannel?.id == voice.id &&
        peer.voiceChannel?.id == voice.id &&
        participants == 2;
    for (var i = 0; i < 360 && !recovered(); i++) {
      await real(() => Future<void>.delayed(const Duration(milliseconds: 250)));
      await tester.pump();
    }
    expect(recovered(), isTrue);
    expect(app.deafened, expectedDeafen);
    for (var i = 0; i < 20; i++) {
      await real(() => Future<void>.delayed(const Duration(milliseconds: 500)));
      await tester.pump();
      expect(
        recovered(),
        isTrue,
        reason: 'Both real rooms and the fresh roster must remain stable',
      );
      expect(app.deafened, expectedDeafen);
    }
    report['stable_pair_seconds'] = 10;
  }
}
