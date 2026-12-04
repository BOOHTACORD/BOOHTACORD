import 'dart:typed_data';

import 'package:boohtacord_desktop/src/core/session/scope.dart';
import 'package:boohtacord_desktop/src/features/realtime/lifecycle/controller.dart';
import 'package:boohtacord_desktop/src/services/client_telemetry.dart';
import 'package:dartastic_opentelemetry/dartastic_opentelemetry.dart';
import 'package:flutter_test/flutter_test.dart';

import 'open_telemetry_support.dart';

void main() {
  testWidgets('upgrade and ready deadlines export distinct timeout reasons', (
    tester,
  ) async {
    final api = SequentialApi();
    final session = api.transport.session.telemetry;
    session.bind('11111111111111111111111111111111', '1');
    final exports = <Uint8List>[];
    ClientTelemetry.session = session;
    await tester.runAsync(
      () => ClientTelemetry.initialize((body) async {
        exports.add(body);
      }),
    );
    final owner = RealtimeController(
      api,
      SessionScope(),
      isReady: () => true,
      expire: () async {},
      invalidatePresence: () {},
      dispatch: (_) {},
      jitter: () => 0,
    );
    final first = owner.connect();
    await tester.pump();
    await tester.pump(const Duration(seconds: 15));
    await tester.pump();
    await first;
    expect(owner.retry?.isActive, isTrue);
    await owner.close();
    owner.dispose();
    final second = RealtimeController(
      api,
      SessionScope(),
      isReady: () => true,
      expire: () async {},
      invalidatePresence: () {},
      dispatch: (_) {},
      jitter: () => 0,
    );
    await second.connect();
    await tester.pump(const Duration(seconds: 15));
    await tester.pump();
    expect(api.sockets.single.closed, isTrue);
    await second.close();
    second.dispose();
    final third = RealtimeController(
      api,
      SessionScope(),
      isReady: () => true,
      expire: () async {},
      invalidatePresence: () {},
      dispatch: (_) {},
      jitter: () => 0,
    );
    await third.connect();
    api.sockets.last.events.addError(StateError('synthetic socket error'));
    await tester.pump();
    await third.close();
    third.dispose();
    final fourth = RealtimeController(
      api,
      SessionScope(),
      isReady: () => true,
      expire: () async {},
      invalidatePresence: () {},
      dispatch: (_) {},
      jitter: () => 0,
    );
    await fourth.connect();
    sendReady(api.sockets.last);
    await tester.pump();
    expect(fourth.connected, isTrue);
    api.sockets.last.events.addError(StateError('synthetic socket error'));
    await tester.pump();
    await tester.pump(const Duration(milliseconds: 500));
    await tester.pump();
    api.sockets.last.events.addError(StateError('retry socket error'));
    await tester.pump();
    await tester.pump(const Duration(milliseconds: 1000));
    await tester.pump();
    sendReady(api.sockets.last);
    await tester.pump();
    expect(fourth.connected, isTrue);
    fourth.dispose();
    await tester.pump();
    await tester.runAsync(OTel.shutdown);
    final terminals = flowTerminals(exports, 'realtime.connect');
    expect(terminals, hasLength(4));
    expect(terminals.map((span) => flowField(span, 'app.flow.outcome')), [
      'timeout',
      'timeout',
      'failed',
      'success',
    ]);
    expect(terminals.map((span) => flowField(span, 'app.flow.reason')), [
      'upgrade_timeout',
      'ready_timeout',
      'socket_error',
      'none',
    ]);
    expectRecoveryAttempts(exports);
  });
}
