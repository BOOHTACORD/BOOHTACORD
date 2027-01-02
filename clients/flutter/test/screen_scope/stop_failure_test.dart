import 'package:boohtacord_desktop/src/core/session/scope.dart';
import 'package:boohtacord_desktop/src/features/screen/lifecycle/controller.dart';
import 'package:boohtacord_desktop/src/services/api_client.dart';
import 'package:boohtacord_desktop/src/features/screen/capture/android.dart';
import 'package:flutter/foundation.dart';
import 'package:flutter/services.dart';
import 'package:flutter_background/flutter_background.dart';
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

class _AndroidDriver extends DelayedScreenDriver {
  @override
  Future<void> disableBackground() => disableAndroidScreenShareBackground();
}

void main() {
  final binding = TestWidgetsFlutterBinding.ensureInitialized();
  for (final throws in [true, false]) {
    test('Android shutdown must be confirmed, throws: $throws', () async {
      debugDefaultTargetPlatformOverride = TargetPlatform.android;
      final messenger = binding.defaultBinaryMessenger;
      const channel = MethodChannel('flutter_background');
      var disables = 0;
      messenger.setMockMethodCallHandler(channel, (call) async {
        if (call.method != 'disableBackgroundExecution') return true;
        if (++disables > 1) return true;
        if (throws) throw PlatformException(code: 'shutdown');
        return false;
      });
      addTearDown(() {
        debugDefaultTargetPlatformOverride = null;
        messenger.setMockMethodCallHandler(channel, null);
      });
      await FlutterBackground.initialize();
      await FlutterBackground.enableBackgroundExecution();
      final room = FakeScreenRoom();
      final driver = _AndroidDriver();
      final track = FakeScreenTrack();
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
      expect(disables, 1);
      expect(driver.stopCalls, 1);
      expect(track.stopCalls, 1);
      expect(owner.activeTrack, isNull);
      expect(owner.phase, ScreenSharePhase.error);
      expect(owner.error, contains('службы'));
      expect(FlutterBackground.isBackgroundExecutionEnabled, isTrue);
      await owner.startScreenShare();
      expect(driver.captureOptions, isNull);
      await owner.stopScreenShare();
      expect(disables, 2);
      expect(driver.stopCalls, 1);
      expect(track.stopCalls, 1);
      expect(driver.published, 0);
      expect(owner.phase, ScreenSharePhase.idle);
      expect(owner.error, isNull);
      expect(FlutterBackground.isBackgroundExecutionEnabled, isFalse);
    });
  }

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
