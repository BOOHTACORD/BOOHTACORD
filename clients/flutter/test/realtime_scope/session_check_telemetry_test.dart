import 'dart:typed_data';

import 'package:boohtacord_desktop/src/core/session/scope.dart';
import 'package:boohtacord_desktop/src/features/realtime/lifecycle/controller.dart';
import 'package:boohtacord_desktop/src/models.dart';
import 'package:boohtacord_desktop/src/services/client_telemetry.dart';
import 'package:dartastic_opentelemetry/dartastic_opentelemetry.dart';
import 'package:flutter_test/flutter_test.dart';

import 'fakes.dart';
import 'open_telemetry_support.dart';

void main() {
  testWidgets('session revalidation records bounded distinct outcomes', (
    tester,
  ) async {
    final exports = <Uint8List>[];
    final apis = List.generate(3, (_) => RealtimeApiFake());
    for (final api in apis) {
      api.transport.session.telemetry.bind(
        '11111111111111111111111111111111',
        '1',
      );
    }
    ClientTelemetry.session = apis.first.transport.session.telemetry;
    await tester.runAsync(
      () => ClientTelemetry.initialize((body) async => exports.add(body)),
    );
    var expired = 0;
    for (var index = 0; index < apis.length; index++) {
      final api = apis[index];
      final owner = RealtimeController(
        api,
        SessionScope(),
        isReady: () => true,
        expire: () async {
          expired++;
        },
        invalidatePresence: () {},
        dispatch: (_) {},
      );
      final pending = owner.checkSession();
      if (index == 0) {
        api.restored.complete(
          const SessionUser(accountId: 'qa', role: 'MEMBER'),
        );
      } else if (index == 1) {
        api.restored.complete(null);
      } else {
        api.restored.completeError(StateError('private response'));
      }
      await pending;
      expect(owner.retry?.isActive ?? false, index != 1);
      owner.dispose();
      await tester.pump();
    }
    await tester.runAsync(OTel.shutdown);
    expect(expired, 1);
    final terminals = flowTerminals(exports, 'realtime.session_check');
    expect(terminals.map((s) => flowField(s, 'app.flow.outcome')), [
      'success',
      'rejected',
      'failed',
    ]);
    expect(terminals.map((s) => flowField(s, 'app.flow.reason')), [
      'none',
      'auth_revoked',
      'session_check_inconclusive',
    ]);
  });
}
