import 'dart:convert';
import 'dart:io';

import 'package:boohtacord_desktop/src/services/audio_preferences.dart';
import 'package:boohtacord_desktop/src/services/client_telemetry.dart';
import 'package:boohtacord_desktop/src/services/native_noise_suppression.dart';
import 'package:dartastic_opentelemetry/dartastic_opentelemetry.dart';
import 'package:dartastic_opentelemetry/proto/opentelemetry_proto_dart.dart'
    as proto;
import 'package:flutter/foundation.dart';
import 'package:flutter_secure_storage/flutter_secure_storage.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:http/http.dart' as http;

import '../../realtime_scope/fakes.dart';

void main() {
  testWidgets('native RNNoise telemetry reaches isolated Tempo through relay', (
    tester,
  ) async {
    final env = Platform.environment;
    final relay = Uri.parse(env['TRACE_QA_RELAY_URL']!);
    expect(relay.scheme, 'http');
    expect(relay.host, '127.0.0.1');
    final previous = HttpOverrides.current;
    HttpOverrides.global = null;
    addTearDown(() {
      HttpOverrides.global = previous;
      debugDefaultTargetPlatformOverride = null;
    });
    debugDefaultTargetPlatformOverride = TargetPlatform.android;
    FlutterSecureStorage.setMockInitialValues({});
    final api = RealtimeApiFake();
    api.transport.session.baseUrl = '${relay.origin}/api/v1';
    final session = api.transport.session.telemetry;
    session.bind(env['TRACE_QA_SESSION'], '1');
    ClientTelemetry.session = session;
    final sent = <Uint8List>[];
    await tester.runAsync(
      () => ClientTelemetry.initialize((body) async {
        sent.add(body);
        await api.submitClientSpans(body);
      }),
    );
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
    noise.failMuted('browser-recovery-failed');
    noise.dispose();
    await tester.runAsync(OTel.shutdown);
    final spans = sent
        .expand(
          (b) => proto.ExportTraceServiceRequest.fromBuffer(b).resourceSpans,
        )
        .expand((r) => r.scopeSpans)
        .expand((s) => s.spans)
        .where((s) => s.name == 'voice.audio.sample');
    expect(spans, hasLength(2));
    final traces = spans
        .map(
          (s) =>
              s.traceId.map((b) => b.toRadixString(16).padLeft(2, '0')).join(),
        )
        .toSet();
    await tester.runAsync(() async {
      final client = http.Client();
      try {
        final deadline = DateTime.now().add(const Duration(seconds: 20));
        final stored = <String>[];
        while (DateTime.now().isBefore(deadline) && traces.isNotEmpty) {
          for (final trace in traces.toList()) {
            final response = await client.get(
              Uri.parse('${env['TRACE_QA_TEMPO_URL']}/api/traces/$trace'),
            );
            if (response.statusCode == 200) {
              expect(jsonDecode(response.body), isNotNull);
              expect(response.body, isNot(contains('synthetic-private-model')));
              stored.add(response.body);
              traces.remove(trace);
            }
          }
          if (traces.isNotEmpty) {
            await Future<void>.delayed(const Duration(milliseconds: 250));
          }
        }
        expect(
          traces,
          isEmpty,
          reason: 'native RNNoise traces absent from Tempo',
        );
        expect(stored.join(), contains('noise.fallback_frames'));
        expect(stored.join(), contains('fallback_failed'));
      } finally {
        client.close();
        api.transport.raw.close();
      }
    });
    debugDefaultTargetPlatformOverride = null;
  }, skip: Platform.environment['TRACE_QA_NATIVE'] != '1');
}
