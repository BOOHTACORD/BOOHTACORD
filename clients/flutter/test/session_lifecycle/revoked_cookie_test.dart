import 'dart:async';

import 'package:boohtacord_desktop/src/features/realtime/lifecycle/controller.dart';
import 'package:boohtacord_desktop/src/features/session/lifecycle/controller.dart';
import 'package:boohtacord_desktop/src/services/api_client.dart';
import 'package:flutter_secure_storage/flutter_secure_storage.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:http/http.dart' as http;
import 'package:http/testing.dart';

import 'fake_effects.dart';

void main() {
  TestWidgetsFlutterBinding.ensureInitialized();
  setUp(() => FlutterSecureStorage.setMockInitialValues({}));

  for (final status in [200, 401]) {
    test(
      'realtime rejection ($status) clears cookie and exits the account',
      () async {
        final api = ApiClient(
          client: MockClient(
            (_) async => http.Response('{"authenticated":false}', status),
          ),
        );
        final store = api.transport.session;
        await store.writeCookie('session=fixture');
        store.telemetry.bindInstallation(
          '12345678-1234-4222-8333-123456789012',
        );
        final session = SessionController(api, effects: effects())
          ..phase = AppPhase.ready;
        final realtime = RealtimeController(
          api,
          session.scope,
          isReady: () => session.phase == AppPhase.ready,
          expire: session.expire,
          invalidatePresence: () {},
          dispatch: (_) {},
        );
        addTearDown(session.dispose);
        addTearDown(realtime.dispose);
        await realtime.checkSession();
        expect(session.phase, AppPhase.signedOut);
        expect(await store.readCookie(), isNull);
        expect(realtime.retry, isNull);
      },
    );
  }

  test(
    'restore forgets an explicitly rejected cookie but keeps it on outage',
    () async {
      var status = 503;
      final api = ApiClient(
        client: MockClient(
          (_) async => http.Response('{"authenticated":false}', status),
        ),
      );
      final store = api.transport.session;
      await store.writeCookie('session=fixture');
      await expectLater(api.currentSession(), throwsA(isA<ApiFailure>()));
      expect(await store.readCookie(), 'session=fixture');
      status = 200;
      expect(await api.currentSession(), isNull);
      expect(await store.readCookie(), isNull);
    },
  );

  test('a delayed unauthenticated result cannot clear a later login', () async {
    final pending = Completer<http.Response>();
    final sent = Completer<void>();
    final api = ApiClient(
      client: MockClient((_) {
        sent.complete();
        return pending.future;
      }),
    );
    final store = api.transport.session;
    await store.writeCookie('session=fixture');
    final stale = expectLater(api.currentSession(), throwsA(isA<ApiFailure>()));
    await sent.future;
    store.scope.begin();
    await store.writeCookie('session=new');
    pending.complete(http.Response('{"authenticated":false}', 200));
    await stale;
    expect(await store.readCookie(), 'session=new');
  });
}
