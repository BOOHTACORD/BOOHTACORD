import 'dart:typed_data';

import 'package:boohtacord_desktop/src/core/session/scope.dart';
import 'package:boohtacord_desktop/src/features/realtime/lifecycle/controller.dart';
import 'package:boohtacord_desktop/src/services/client_telemetry.dart';
import 'package:dartastic_opentelemetry/dartastic_opentelemetry.dart';
import 'package:flutter_test/flutter_test.dart';

import 'fakes.dart';
import 'open_telemetry_support.dart';

void main() {
  testWidgets('deadline retries but a superseded check does not', (
    tester,
  ) async {
    final exports = <Uint8List>[];
    final api = RealtimeApiFake();
    api.transport.session.telemetry.bind(
      '11111111111111111111111111111111',
      '1',
    );
    ClientTelemetry.session = api.transport.session.telemetry;
    await tester.runAsync(
      () => ClientTelemetry.initialize((body) async => exports.add(body)),
    );
    RealtimeController owner() => RealtimeController(
      api,
      SessionScope(),
      isReady: () => true,
      expire: () async {},
      invalidatePresence: () {},
      dispatch: (_) {},
    );
    final timeout = owner();
    final pendingTimeout = timeout.checkSession();
    await tester.pump(const Duration(seconds: 10));
    await pendingTimeout;
    expect(timeout.retry?.isActive, isTrue);
    timeout.dispose();
    await tester.pump();
    final otherApi = RealtimeApiFake();
    otherApi.transport.session.telemetry.bind(
      '11111111111111111111111111111111',
      '1',
    );
    final cancelled = RealtimeController(
      otherApi,
      SessionScope(),
      isReady: () => true,
      expire: () async {},
      invalidatePresence: () {},
      dispatch: (_) {},
    );
    final pendingCancel = cancelled.checkSession();
    await cancelled.close();
    await pendingCancel;
    expect(cancelled.retry, isNull);
    cancelled.dispose();
    await tester.runAsync(OTel.shutdown);
    final terminals = flowTerminals(exports, 'realtime.session_check');
    expect(terminals.map((s) => flowField(s, 'app.flow.outcome')), [
      'timeout',
      'superseded',
    ]);
    expect(terminals.map((s) => flowField(s, 'app.flow.reason')), [
      'session_check_inconclusive',
      'generation_changed',
    ]);
  });
}
