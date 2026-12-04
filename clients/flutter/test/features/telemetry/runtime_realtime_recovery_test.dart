import 'dart:convert';
import 'dart:io';

import 'package:boohtacord_desktop/src/core/session/scope.dart';
import 'package:boohtacord_desktop/src/features/realtime/lifecycle/controller.dart';
import 'package:boohtacord_desktop/src/features/telemetry/action_scope/action.dart';
import 'package:boohtacord_desktop/src/services/client_telemetry.dart';
import 'package:dartastic_opentelemetry/dartastic_opentelemetry.dart';
import 'package:flutter_secure_storage/flutter_secure_storage.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:http/http.dart' as http;

import '../../realtime_scope/fakes.dart';

void main() {
  testWidgets('native realtime recovery duration reaches actual Tempo', (
    tester,
  ) async {
    final env = Platform.environment;
    final relay = Uri.parse(env['TRACE_QA_RELAY_URL']!);
    expect(relay.scheme, 'http');
    expect(relay.host, '127.0.0.1');
    final previousHttp = HttpOverrides.current;
    HttpOverrides.global = null;
    addTearDown(() => HttpOverrides.global = previousHttp);
    FlutterSecureStorage.setMockInitialValues({});
    final api = RealtimeApiFake();
    api.transport.session.baseUrl = '${relay.origin}/api/v1';
    final session = api.transport.session.telemetry;
    session.bind(env['TRACE_QA_SESSION'], '1');
    ClientTelemetry.session = session;
    await tester.runAsync(
      () => ClientTelemetry.initialize(api.submitClientSpans),
    );
    final owner = RealtimeController(
      api,
      SessionScope(),
      isReady: () => true,
      expire: () async {},
      invalidatePresence: () {},
      dispatch: (_) {},
    );
    owner.hadConnection = true;
    owner.connected = true;
    owner.handleClosed(reason: 'socket_error');
    await tester.runAsync(
      () => Future<void>.delayed(const Duration(milliseconds: 20)),
    );
    final action = ActionScope('realtime.reconnect', session, enabled: true);
    owner.handshake = action;
    owner.receive(
      jsonEncode({
        'event_id': 'ready',
        'kind': 'connection.ready',
        'payload': {},
      }),
    );
    expect(action.complete, isTrue);
    final traceID = action.span!.spanContext.traceId.toString();
    await owner.close();
    owner.dispose();
    await tester.runAsync(() async {
      await OTel.shutdown();
      final client = http.Client();
      try {
        final deadline = DateTime.now().add(const Duration(seconds: 20));
        while (DateTime.now().isBefore(deadline)) {
          final response = await client.get(
            Uri.parse('${env['TRACE_QA_TEMPO_URL']}/api/traces/$traceID'),
          );
          if (response.statusCode == 200) {
            expect(jsonDecode(response.body), isNotNull);
            expect(
              response.body,
              contains('app.realtime.recovery.duration_ms'),
            );
            expect(response.body, contains('realtime.reconnect'));
            return;
          }
          await Future<void>.delayed(const Duration(milliseconds: 250));
        }
        fail('native recovery trace absent from actual Tempo');
      } finally {
        client.close();
        api.transport.raw.close();
      }
    });
  }, skip: Platform.environment['TRACE_QA_NATIVE'] != '1');
}
