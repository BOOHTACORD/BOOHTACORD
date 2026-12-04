import 'package:boohtacord_desktop/src/core/session/scope.dart';
import 'package:boohtacord_desktop/src/features/realtime/lifecycle/controller.dart';
import 'package:boohtacord_desktop/src/features/realtime/lifecycle/telemetry/recovery_duration.dart';
import 'package:flutter_test/flutter_test.dart';

import 'fakes.dart';

void main() {
  test(
    'timing starts only after ready, survives retries and resets on close',
    () {
      final owner = RealtimeController(
        RealtimeApiFake(),
        SessionScope(),
        isReady: () => true,
        expire: () async {},
        invalidatePresence: () {},
        dispatch: (_) {},
      );
      beginRealtimeRecoveryTiming(owner);
      expect(owner.recoveryWatch, isNull);
      owner.hadConnection = true;
      beginRealtimeRecoveryTiming(owner);
      final first = owner.recoveryWatch;
      beginRealtimeRecoveryTiming(owner);
      expect(owner.recoveryWatch, same(first));
      resetRealtimeRecoveryTiming(owner);
      expect(owner.recoveryWatch, isNull);
      expect(owner.hadConnection, isFalse);
      owner.dispose();
    },
  );
}
