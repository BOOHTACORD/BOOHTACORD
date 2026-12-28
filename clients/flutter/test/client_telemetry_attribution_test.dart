import 'dart:io';
import 'dart:typed_data';

import 'package:boohtacord_desktop/src/app_version.dart';
import 'package:boohtacord_desktop/src/core/session/scope.dart';
import 'package:boohtacord_desktop/src/features/telemetry/action_scope/action.dart';
import 'package:boohtacord_desktop/src/features/telemetry/action_scope/session.dart';
import 'package:boohtacord_desktop/src/features/telemetry/export/session_processor.dart';
import 'package:boohtacord_desktop/src/services/client_telemetry.dart';
import 'package:boohtacord_desktop/src/services/tracing_http_client.dart';
import 'package:dartastic_opentelemetry/dartastic_opentelemetry.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:http/http.dart' as http;
import 'package:http/testing.dart';

void main() {
  test(
    'diagnostic client identity is limited to the currently bound API',
    () async {
      final session = TelemetrySession(
        SessionScope().capture,
        () => 'https://synthetic.invalid/api/v1',
      );
      final exports = <Uint8List>[];
      final processor = SessionSpanProcessor(
        (body) async => exports.add(body),
        () => session,
      );
      await OTel.initialize(
        serviceName: 'synthetic-qa',
        tracerName: 'qa',
        spanProcessor: processor,
        enableMetrics: false,
        enableLogs: false,
        detectPlatformResources: false,
      );
      ClientTelemetry.enabled = true;
      addTearDown(() async {
        await OTel.shutdown();
        ClientTelemetry.enabled = false;
      });
      final seen = <Map<String, String>>[];
      final client = TracingHttpClient(
        MockClient((request) async {
          seen.add(
            request.headers.map(
              (key, value) => MapEntry(key.toLowerCase(), value),
            ),
          );
          return http.Response('', 204);
        }),
        session,
      );
      final own = Uri.parse('https://synthetic.invalid/api/v1/direct-messages');
      await client.get(own);
      session.bind('1' * 32, '1');
      await client.get(own);
      await client.put(
        Uri.parse(
          'https://synthetic.invalid/api/v1/voice/leases/viewer/screen-viewers/owner',
        ),
      );
      await client.get(
        Uri.parse('https://outside.invalid/api/v1/direct-messages'),
      );
      await client.get(Uri.parse('https://synthetic.invalid/outside'));
      await client.post(
        Uri.parse('https://synthetic.invalid/api/v1/telemetry/traces'),
      );
      session.reset();
      await client.get(own);
      session.bind('2' * 32, '1');
      ClientTelemetry.enabled = false;
      await client.get(own);
      final os = Platform.operatingSystem;
      final supported = {'android', 'ios', 'windows', 'macos'}.contains(os);
      for (final index in [1, 2]) {
        expect(seen[index]['x-client-platform'], supported ? os : null);
        expect(
          seen[index]['x-client-version'],
          supported ? appVersionName : null,
        );
        expect(seen[index]['x-telemetry-session'], supported ? '1' * 32 : null);
        expect(seen[index]['x-app-flow'], isNull);
      }
      for (final index in [0, 3, 4, 5, 6, 7]) {
        expect(seen[index]['x-client-platform'], isNull);
        expect(seen[index]['x-client-version'], isNull);
        expect(seen[index]['x-telemetry-session'], isNull);
      }
      ClientTelemetry.enabled = true;
      final other = TelemetrySession(SessionScope().capture, session.readOrigin)
        ..bind('3' * 32, '1');
      final foreign = ActionScope('voice.join', other, enabled: true);
      final current = ActionScope('voice.join', session, enabled: true);
      try {
        await foreign.run(() => client.get(own));
        await current.run(() async {
          await client.get(own);
          current.finish('success');
          await client.get(own);
        });
      } finally {
        foreign.finish('success');
        current.finish('success');
      }
      expect(seen[9]['traceparent'], isNotEmpty);
      expect(seen[9]['x-app-flow'], current.id);
      expect(seen[9]['x-telemetry-session'], session.binding);
      for (final index in [8, 10]) {
        expect(seen[index]['x-app-flow'], isNull);
        expect(seen[index]['x-telemetry-session'], isNot(other.binding));
        expect(seen[index]['traceparent'], isNull);
      }
    },
  );
}
