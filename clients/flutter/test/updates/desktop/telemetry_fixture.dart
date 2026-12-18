import 'dart:io';

import 'package:boohtacord_desktop/src/app_version.dart';
import 'package:boohtacord_desktop/src/core/session/scope.dart';
import 'package:boohtacord_desktop/src/features/telemetry/action_scope/session.dart';
import 'package:boohtacord_desktop/src/services/api_client.dart';
import 'package:boohtacord_desktop/src/services/client_telemetry.dart';
import 'package:dartastic_opentelemetry/dartastic_opentelemetry.dart';
import 'package:dartastic_opentelemetry/proto/opentelemetry_proto_dart.dart'
    as proto;
import 'package:flutter/foundation.dart';
import 'package:flutter_secure_storage/flutter_secure_storage.dart';
import 'package:flutter_test/flutter_test.dart';

import 'telemetry_readback.dart';

Future<void> verifyCoordinatorTelemetry(Future<void> Function() perform) async {
  final environment = Platform.environment;
  final runtime = environment['TRACE_QA_NATIVE'] == '1';
  final previous = HttpOverrides.current;
  final platform = debugDefaultTargetPlatformOverride;
  debugDefaultTargetPlatformOverride = TargetPlatform.windows;
  ApiClient? api;
  final exports = <Uint8List>[];
  try {
    final session = TelemetrySession(
      SessionScope().capture,
      () => 'https://synthetic.invalid/api/v1',
    )..bind('1' * 32, '1');
    if (runtime) {
      expect(Platform.operatingSystem, 'windows');
      final relay = Uri.parse(environment['TRACE_QA_RELAY_URL']!);
      expect(relay.scheme, 'http');
      expect(relay.host, '127.0.0.1');
      HttpOverrides.global = null;
      FlutterSecureStorage.setMockInitialValues({});
      api = ApiClient();
      api.transport.session.baseUrl = '${relay.origin}/api/v1';
      api.transport.session.telemetry.bind(
        environment['TRACE_QA_SESSION'],
        '1',
      );
    }
    ClientTelemetry.session = api?.transport.session.telemetry ?? session;
    await ClientTelemetry.initialize((body) async {
      exports.add(body);
      await api?.submitClientSpans(body);
    });
    try {
      await perform();
    } finally {
      await OTel.shutdown();
    }
    final spans = exports
        .expand(
          (b) => proto.ExportTraceServiceRequest.fromBuffer(b).resourceSpans,
        )
        .expand((r) => r.scopeSpans)
        .expand((s) => s.spans)
        .where((span) => span.name == 'desktop.update')
        .toList();
    String field(proto.Span span, String name) =>
        span.attributes.singleWhere((a) => a.key == name).value.stringValue;
    expect(spans.map((s) => field(s, 'phase')), [
      'download',
      'stage',
      'ready',
      'apply',
      'failed',
    ]);
    for (final span in spans) {
      expect(field(span, 'version'), '1.0.2');
      expect(field(span, 'app.client.version'), appVersionName);
      expect(field(span, 'platform'), 'windows');
    }
    expect(field(spans.last, 'reason'), 'native_apply');
    expect(spans.last.status.code.value, 2);
    if (runtime) {
      await verifyStoredDesktopUpdates(
        spans,
        environment['TRACE_QA_TEMPO_URL']!,
      );
    }
  } finally {
    ClientTelemetry.enabled = false;
    ClientTelemetry.session = null;
    api?.transport.raw.close();
    HttpOverrides.global = previous;
    debugDefaultTargetPlatformOverride = platform;
  }
}
