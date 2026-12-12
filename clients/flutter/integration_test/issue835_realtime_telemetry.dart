import 'dart:typed_data';

import 'package:boohtacord_desktop/src/services/api_client.dart';
import 'package:boohtacord_desktop/src/services/client_telemetry.dart';
import 'package:boohtacord_desktop/src/services/audio_preferences.dart';
import 'package:boohtacord_desktop/src/services/native_noise_suppression.dart';
import 'package:dartastic_opentelemetry/dartastic_opentelemetry.dart';
import 'package:dartastic_opentelemetry/proto/opentelemetry_proto_dart.dart'
    as proto;
import 'package:flutter_test/flutter_test.dart';

class RealtimeTelemetryCapture {
  final exports = <Uint8List>[];

  Future<void> start(ApiClient api) async {
    final session = api.transport.session.telemetry;
    session.bind('11111111111111111111111111111111', '1');
    ClientTelemetry.session = session;
    await ClientTelemetry.initialize((body) async => exports.add(body));
  }

  Future<void> exerciseNoise() async {
    final noise = NativeNoiseSuppression(
      invoke: (_, _) async => {
        'supported': true,
        'effectiveEngine': 'rnnoise',
        'processedFrames': 100,
        'fallbackFrames': 1,
        'rnnoiseModelId': 'synthetic-private-model',
      },
    );
    expect(
      await noise.prepare(NoiseSuppressionMode.rnnoise),
      NoiseSuppressionMode.rnnoise,
    );
    noise.dispose();
  }

  Future<void> verify() async {
    await OTel.shutdown();
    final all = exports
        .expand(
          (body) =>
              proto.ExportTraceServiceRequest.fromBuffer(body).resourceSpans,
        )
        .expand((resource) => resource.scopeSpans)
        .expand((scope) => scope.spans)
        .toList();
    final noise = all.where((span) => span.name == 'voice.audio.sample');
    expect(noise, hasLength(1));
    final attributes = {
      for (final value in noise.single.attributes)
        value.key: value.value.stringValue,
    };
    expect(attributes['noise.engine'], 'rnnoise');
    expect(attributes['noise.processed'], 'yes');
    expect(attributes['noise.fallback_frames'], 'yes');
    expect(attributes.toString(), isNot(contains('synthetic-private-model')));
    final spans = all.where((span) => span.name == 'realtime.reconnect');
    final recovered = spans.where(
      (span) => span.attributes.any(
        (attribute) =>
            attribute.key == 'app.flow.outcome' &&
            attribute.value.stringValue == 'success',
      ),
    );
    expect(recovered, hasLength(1));
    final trigger = recovered.single.attributes.singleWhere(
      (attribute) => attribute.key == 'app.realtime.trigger',
    );
    expect(trigger.value.stringValue, 'malformed_envelope');
    final duration = recovered.single.attributes.singleWhere(
      (attribute) => attribute.key == 'app.realtime.recovery.duration_ms',
    );
    expect(duration.value.intValue.toInt(), greaterThan(0));
  }
}
