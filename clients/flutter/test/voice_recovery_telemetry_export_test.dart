import 'dart:typed_data';

import 'package:boohtacord_desktop/src/core/session/scope.dart';
import 'package:boohtacord_desktop/src/features/telemetry/action_scope/session.dart';
import 'package:boohtacord_desktop/src/features/voice/recovery_telemetry/state.dart';
import 'package:boohtacord_desktop/src/services/client_telemetry.dart';
import 'package:dartastic_opentelemetry/dartastic_opentelemetry.dart';
import 'package:dartastic_opentelemetry/proto/opentelemetry_proto_dart.dart'
    as proto;
import 'package:flutter_test/flutter_test.dart';

void main() {
  test(
    'exports bounded recovery observations through client telemetry',
    () async {
      final exports = <Uint8List>[];
      ClientTelemetry.session = TelemetrySession(
        SessionScope().capture,
        () => 'https://example.test',
      );
      ClientTelemetry.session!.bind('11111111111111111111111111111111', '1');
      await ClientTelemetry.initialize((body) async => exports.add(body));
      final recovery = VoiceRecoveryTelemetry();
      recovery.start();
      recovery.attempt();
      recovery.retry('network', delayMs: 24000);
      recovery.finish('success', 'none');
      await OTel.shutdown();

      final spans = exports
          .expand(
            (body) =>
                proto.ExportTraceServiceRequest.fromBuffer(body).resourceSpans,
          )
          .expand((resource) => resource.scopeSpans)
          .expand((scope) => scope.spans)
          .where((span) => span.name == 'voice.reconnect')
          .toList();
      expect(spans, hasLength(3));
      final retry = spans.singleWhere(
        (span) => span.attributes.any(
          (attr) =>
              attr.key == 'app.voice.recovery.event' &&
              attr.value.stringValue == 'retry',
        ),
      );
      expect(
        retry.attributes
            .singleWhere((attr) => attr.key == 'app.voice.recovery.delay_ms')
            .value
            .intValue
            .toInt(),
        24000,
      );
      expect(
        retry.attributes
            .where((attr) => attr.key.startsWith('app.voice.recovery.'))
            .map((attr) => attr.key)
            .toSet(),
        {
          'app.voice.recovery.event',
          'app.voice.recovery.reason',
          'app.voice.recovery.attempt',
          'app.voice.recovery.duration_ms',
          'app.voice.recovery.delay_ms',
        },
      );
    },
  );
}
