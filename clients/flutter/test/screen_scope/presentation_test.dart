import 'package:boohtacord_desktop/src/core/session/scope.dart';
import 'package:boohtacord_desktop/src/features/screen/lifecycle/controller.dart';
import 'package:boohtacord_desktop/src/services/api_client.dart';
import 'package:flutter/services.dart';
import 'package:flutter_test/flutter_test.dart';

import 'fakes.dart';

void main() {
  test(
    'cancelled source remains informational, permission failure is actionable',
    () async {
      for (final cancelled in [true, false]) {
        final driver = DelayedScreenDriver();
        final room = FakeScreenRoom();
        final owner = ScreenShareController(
          ApiClient(),
          SessionScope(),
          readRoom: () => room,
          voiceReady: () => true,
          driver: driver,
        );
        addTearDown(owner.dispose);
        final starting = owner.startScreenShare();
        await Future<void>.delayed(Duration.zero);
        driver.captured.completeError(
          PlatformException(
            code: cancelled ? 'USER_CANCELLED' : 'NotAllowedError',
            message: 'untrusted',
          ),
        );
        await starting;
        expect(owner.notice, cancelled ? contains('отменён') : isNull);
        expect(owner.error, cancelled ? isNull : contains('Разрешите'));
        await owner.stopScreenShare();
        expect(owner.notice, isNull);
      }
    },
  );
}
