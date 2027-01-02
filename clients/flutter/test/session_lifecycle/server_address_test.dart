import 'package:boohtacord_desktop/src/features/session/lifecycle/controller.dart';
import 'package:boohtacord_desktop/src/models.dart';
import 'package:boohtacord_desktop/src/services/api_client.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:shared_preferences/shared_preferences.dart';

import 'fake_effects.dart';
import 'server_address_storage.dart';

void main() {
  TestWidgetsFlutterBinding.ensureInitialized();
  late AddressStorage prefs;
  late SessionController state;
  setUp(() {
    prefs = AddressStorage();
    state = SessionController(prefs.api, effects: effects())
      ..phase = AppPhase.ready
      ..user = const SessionUser(accountId: 'synthetic', role: 'MEMBER');
    addTearDown(state.dispose);
  });

  for (final failure in [
    Fault.refused,
    Fault.write,
    Fault.read,
    Fault.deleteA,
    Fault.deleteB,
    Fault.legacy,
  ]) {
    test(
      'address failure ${failure.name} signs out, preserves A and allows retry',
      () async {
        await prefs.start(failure);
        final previous = state.scope.capture();
        await expectLater(state.setServer(second), throwsA(isA<ApiFailure>()));
        expect(previous.isActive, isFalse);
        expect(state.scope.capture().isActive, isFalse);
        expect(state.user, isNull);
        expect(state.phase, AppPhase.signedOut);
        expect(prefs.api.baseUrl, first);
        expect(
          (await SharedPreferences.getInstance()).getString('server_url'),
          first,
        );
        expect(prefs.disk[serverKey], first);
        expect(await prefs.restart(), first);

        await state.setServer('https://b.invalid/');
        expect(prefs.api.baseUrl, second);
        expect(prefs.secure, isEmpty);
        expect(await prefs.restart(), second);
      },
    );
  }

  test(
    'failed reload never lets a new store trust the speculative cache',
    () async {
      await prefs.start(Fault.reload);
      await expectLater(state.setServer(second), throwsA(isA<ApiFailure>()));
      prefs.fault = Fault.none;
      final next = OfflineApi();
      await next.initialize();
      expect(next.baseUrl, first);
      expect(await prefs.restart(), first);
    },
  );

  for (final mode in [Fault.none, Fault.afterWrite]) {
    test('confirmed address survives restart after ${mode.name}', () async {
      await prefs.start(mode);
      final previous = state.scope.capture();
      await state.setServer(second);
      expect(previous.isActive, isFalse);
      expect(state.user, isNull);
      expect(state.phase, AppPhase.signedOut);
      expect(prefs.api.baseUrl, second);
      expect(prefs.secure, isEmpty);
      expect(
        (await SharedPreferences.getInstance()).getString('server_url'),
        second,
      );
      expect(await prefs.restart(), second);
    });
  }

  test('a refused write to the same address cannot prove a new save', () async {
    await prefs.start(Fault.refused);
    await expectLater(state.setServer(first), throwsA(isA<ApiFailure>()));
    expect(prefs.api.baseUrl, first);
    expect(await prefs.restart(), first);
  });

  for (final invalid in ['https://', 'http://b.invalid', '']) {
    test('invalid address "$invalid" preserves the current session', () async {
      await prefs.start(Fault.none);
      final ticket = state.scope.capture();
      await expectLater(state.setServer(invalid), throwsA(isA<ApiFailure>()));
      expect(ticket.isActive, isTrue);
      expect(state.user, isNotNull);
      expect(state.phase, AppPhase.ready);
      expect(prefs.stores, 0);
      expect(prefs.secure.keys, containsAll([keyA, keyB, legacy]));
      expect(prefs.api.baseUrl, first);
    });
  }
}
