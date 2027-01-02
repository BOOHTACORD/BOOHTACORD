import 'dart:typed_data';

import 'package:boohtacord_desktop/src/core/session/scope.dart';
import 'package:boohtacord_desktop/src/features/realtime/lifecycle/controller.dart';
import 'package:boohtacord_desktop/src/services/client_telemetry.dart';
import 'package:dartastic_opentelemetry/dartastic_opentelemetry.dart';
import 'package:flutter_test/flutter_test.dart';

import 'fakes.dart';
import 'manual_reconnect_test.dart' show DelayedReconnectApi;
import 'open_telemetry_support.dart';

void main() {
  test('obsolete failures cannot relabel a manual reconnect', () async {
    final exports = <Uint8List>[];
    await ClientTelemetry.initialize((body) async {
      exports.add(body);
    });
    final triggers = <String?>[];
    final api = DelayedReconnectApi();
    final session = api.transport.session.telemetry;
    session.bind('11111111111111111111111111111111', '1');
    ClientTelemetry.session = session;
    for (final early in [true, false]) {
      api.openings.clear();
      final owner = RealtimeController(
        api,
        SessionScope(),
        isReady: () => true,
        expire: () async {},
        invalidatePresence: () {},
        dispatch: (_) {},
      )..hadConnection = true;
      final first = owner.connect();
      await Future<void>.delayed(Duration.zero);
      if (early) api.openings.first.completeError(StateError('early'));
      final next = owner.reconnectNow();
      await Future<void>.delayed(Duration.zero);
      final socket = SocketFake();
      api.openings.last.complete(socket);
      await next;
      sendReady(socket);
      await Future<void>.delayed(Duration.zero);
      if (!early) api.openings.first.completeError(StateError('late'));
      await first;
      await Future<void>.delayed(Duration.zero);
      triggers.add(owner.recoveryTrigger);
      expect(owner.connected, isTrue);
      expect(owner.retry, isNull);
      expect(owner.socket, same(socket));
      expect(api.openings, hasLength(2));
      await owner.close();
      owner.dispose();
    }
    await OTel.shutdown();
    final spans = flowTerminals(exports, 'realtime.reconnect');
    expect(spans.map((span) => flowField(span, 'app.flow.outcome')), [
      'cancelled',
      'success',
      'cancelled',
      'success',
    ]);
    for (final span in [spans[1], spans[3]]) {
      expect(flowField(span, 'app.realtime.trigger'), 'manual_reconnect');
    }
    expect(triggers, ['manual_reconnect', 'manual_reconnect']);
  });
}
