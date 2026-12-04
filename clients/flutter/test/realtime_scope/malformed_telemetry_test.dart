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
  testWidgets('malformed frames finish attempts with their actual reason', (
    tester,
  ) async {
    final api = RealtimeApiFake();
    final session = api.transport.session.telemetry;
    session.bind('11111111111111111111111111111111', '1');
    final exports = <Uint8List>[];
    ClientTelemetry.session = session;
    await tester.runAsync(
      () => ClientTelemetry.initialize((body) async => exports.add(body)),
    );
    for (final frame in [
      42,
      '[]',
      '{',
      '{"event_id":"bad","kind":"maintenance.snapshot","payload":{}}',
    ]) {
      final owner = RealtimeController(
        api,
        SessionScope(),
        isReady: () => true,
        expire: () async {},
        invalidatePresence: () {},
        dispatch: (_) {},
      );
      owner.handshake = ActionScope('realtime.connect', session, enabled: true);
      owner.receive(frame);
      expect(owner.recoveryTrigger, 'malformed_envelope');
      owner.dispose();
      await tester.pump();
    }
    await tester.runAsync(OTel.shutdown);
    final terminals = flowTerminals(exports, 'realtime.connect');
    expect(terminals, hasLength(4));
    expect(
      terminals.map((s) => flowField(s, 'app.flow.outcome')),
      everyElement('failed'),
    );
    expect(
      terminals.map((s) => flowField(s, 'app.flow.reason')),
      everyElement('malformed_envelope'),
    );
  });
}
