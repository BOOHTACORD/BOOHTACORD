import 'dart:convert';
import 'dart:typed_data';

import 'package:boohtacord_desktop/src/core/session/scope.dart';
import 'package:boohtacord_desktop/src/features/realtime/lifecycle/controller.dart';
import 'package:boohtacord_desktop/src/features/telemetry/action_scope/action.dart';
import 'package:boohtacord_desktop/src/services/client_telemetry.dart';
import 'package:dartastic_opentelemetry/dartastic_opentelemetry.dart';
import 'package:flutter_test/flutter_test.dart';

import 'fakes.dart';
import 'open_telemetry_support.dart';

void main() {
  testWidgets('ready completes measured recovery and close clears its scope', (
    tester,
  ) async {
    final api = RealtimeApiFake(), exports = <Uint8List>[];
    final session = api.transport.session.telemetry;
    session.bind('11111111111111111111111111111111', '1');
    ClientTelemetry.session = session;
    await tester.runAsync(
      () => ClientTelemetry.initialize((body) async => exports.add(body)),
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
    owner.handshake = ActionScope('realtime.reconnect', session, enabled: true);
    owner.receive(
      jsonEncode({
        'event_id': 'ready',
        'kind': 'connection.ready',
        'payload': {},
      }),
    );
    expect(owner.connected, isTrue);
    await owner.close();
    expect(owner.hadConnection, isFalse);
    owner.dispose();
    await tester.runAsync(OTel.shutdown);
    final span = flowTerminals(exports, 'realtime.reconnect').single;
    expect(flowField(span, 'app.flow.outcome'), 'success');
    expect(
      flowIntField(span, 'app.realtime.recovery.duration_ms'),
      inInclusiveRange(20, 5000),
    );
  });
}
