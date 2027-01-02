import 'package:boohtacord_desktop/src/features/session/lifecycle/controller.dart';
import 'package:boohtacord_desktop/src/models.dart';
import 'package:flutter_test/flutter_test.dart';

import 'fake_effects.dart';
import 'server_address_storage.dart';

void main() {
  TestWidgetsFlutterBinding.ensureInitialized();

  for (final before in [true, false]) {
    test(
      'failure ${before ? "before" : "after"} credential change restores only an untouched account',
      () async {
        final prefs = AddressStorage();
        await prefs.start(Fault.none);
        Future<void> fail() async =>
            throw StateError('synthetic cleanup failure');
        var resumed = 0;
        final state =
            SessionController(
                prefs.api,
                effects: effects(
                  beforeServerChange: before ? fail : null,
                  clearServer: before ? null : fail,
                  resume: () async {
                    resumed++;
                  },
                ),
              )
              ..phase = AppPhase.ready
              ..user = const SessionUser(
                accountId: 'synthetic',
                role: 'MEMBER',
              );
        addTearDown(state.dispose);
        final previous = state.scope.capture();
        await expectLater(state.setServer(second), throwsStateError);
        expect(previous.isActive, isFalse);
        expect(state.scope.capture().isActive, before);
        expect(state.user != null, before);
        expect(state.phase, before ? AppPhase.ready : AppPhase.signedOut);
        expect(resumed, before ? 1 : 0);
        expect(prefs.secure.isEmpty, !before);
        final expected = before ? first : second;
        expect(prefs.api.baseUrl, expected);
        expect(await prefs.restart(), expected);
      },
    );
  }
}
