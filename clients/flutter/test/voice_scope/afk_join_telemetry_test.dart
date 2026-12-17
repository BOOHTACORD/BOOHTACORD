import 'package:boohtacord_desktop/src/features/voice/lifecycle/controller.dart';
import 'package:boohtacord_desktop/src/services/client_telemetry.dart';
import 'package:dartastic_opentelemetry/dartastic_opentelemetry.dart';
import 'package:dartastic_opentelemetry/proto/opentelemetry_proto_dart.dart'
    as proto;
import 'package:flutter/services.dart';
import 'package:flutter_test/flutter_test.dart';

import 'api.dart';
import 'fakes.dart';

void main() {
  TestWidgetsFlutterBinding.ensureInitialized();
  const audioChannel = MethodChannel('boohtacord/audio_devices');
  setUp(() {
    TestDefaultBinaryMessengerBinding.instance.defaultBinaryMessenger
        .setMockMethodCallHandler(audioChannel, (_) async => null);
  });
  tearDown(() {
    TestDefaultBinaryMessengerBinding.instance.defaultBinaryMessenger
        .setMockMethodCallHandler(audioChannel, null);
  });
  test(
    'AFK arrival tags a successful join without tagging ordinary listeners',
    () async {
      final api = DelayedVoiceApi();
      final ordinary = VoiceHarness(api: api);
      final afk = VoiceHarness(api: api);
      final failed = VoiceHarness(api: api);
      addTearDown(ordinary.dispose);
      addTearDown(afk.dispose);
      addTearDown(failed.dispose);
      api.credential.complete(('lease', credential));
      final telemetry = api.transport.session.telemetry;
      telemetry.bind('11111111111111111111111111111111', '1');
      final exports = <Uint8List>[];
      ClientTelemetry.session = telemetry;
      await ClientTelemetry.initialize((body) async => exports.add(body));
      try {
        final ordinaryJoin = ordinary.owner.joinVoice(
          channel,
          listenerOnly: true,
        );
        await ordinary.room.connectStarted.future;
        ordinary.room.connecting.complete();
        await ordinaryJoin;
        expect(
          ordinary.owner.voicePhase,
          VoicePhase.listener,
          reason: ordinary.error,
        );
        await ordinary.owner.leaveVoice();

        final afkJoin = afk.owner.joinVoice(
          channel,
          listenerOnly: true,
          trigger: VoiceJoinTrigger.afkMove,
        );
        await afk.room.connectStarted.future;
        afk.room.connecting.complete();
        await afkJoin;
        expect(afk.owner.voicePhase, VoicePhase.listener, reason: afk.error);
        await afk.owner.leaveVoice();
        final failedJoin = failed.owner.joinVoice(
          channel,
          listenerOnly: true,
          trigger: VoiceJoinTrigger.afkMove,
        );
        await failed.room.connectStarted.future;
        failed.room.connecting.completeError(
          StateError('synthetic-unavailable'),
        );
        await failedJoin;
        expect(failed.owner.voicePhase, VoicePhase.error);
      } finally {
        await OTel.shutdown();
        ClientTelemetry.enabled = false;
        ClientTelemetry.session = null;
      }
      final terminal = exports
          .expand(
            (body) =>
                proto.ExportTraceServiceRequest.fromBuffer(body).resourceSpans,
          )
          .expand((resource) => resource.scopeSpans)
          .expand((scope) => scope.spans)
          .where((span) => span.name == 'voice.join')
          .map(
            (span) => {
              for (final attr in span.attributes)
                attr.key: attr.value.stringValue,
            },
          )
          .where((attributes) => attributes['app.flow.record'] == 'terminal')
          .toList();
      expect(terminal, hasLength(3));
      expect(terminal.map((span) => span['app.flow.outcome']), [
        'success',
        'success',
        'failed',
      ]);
      expect(terminal.map((span) => span['app.voice.join.trigger']), [
        null,
        'afk_move',
        'afk_move',
      ]);
    },
  );
}
