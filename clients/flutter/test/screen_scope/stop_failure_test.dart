import 'package:boohtacord_desktop/src/core/session/scope.dart';
import 'package:boohtacord_desktop/src/features/screen/lifecycle/controller.dart';
import 'package:boohtacord_desktop/src/services/api_client.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:livekit_client/livekit_client.dart';

import 'fakes.dart';

class _FailingUnpublish extends DelayedScreenDriver {
  @override
  Future<void> stop(Room room) async {
    await super.stop(room);
    if (stopCalls == 1) throw StateError('unpublish failed');
  }
}

class _FailingTrack extends FakeScreenTrack {
  @override
  Future<bool> stop() async {
    await super.stop();
    throw StateError('capture stop failed');
  }
}

void main() {
  for (final failTrack in [false, true]) {
    test(
      'release background on stop failure, track error: $failTrack',
      () async {
        final room = FakeScreenRoom();
        final driver = failTrack ? DelayedScreenDriver() : _FailingUnpublish();
        final track = failTrack ? _FailingTrack() : FakeScreenTrack();
        final owner = ScreenShareController(
          ApiClient(),
          SessionScope(),
          readRoom: () => room,
          voiceReady: () => true,
          driver: driver,
        );
        addTearDown(owner.dispose);
        owner.activeTrack = track;
        owner.phase = ScreenSharePhase.sharing;

        await Future.wait([owner.stopScreenShare(), owner.stopScreenShare()]);

        expect(driver.stopCalls, 1);
        expect(track.stopCalls, failTrack ? 2 : 1);
        expect(driver.backgroundDisableCalls, 1);
        expect(owner.activeTrack, isNull);
        expect(owner.phase, ScreenSharePhase.error);
        expect(owner.error, isNotNull);
        await owner.stopScreenShare();
        expect(owner.phase, ScreenSharePhase.idle);
        expect(owner.error, isNull);
      },
    );
  }
}
