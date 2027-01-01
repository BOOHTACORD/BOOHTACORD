import 'controller.dart';
import '../../telemetry/action_scope/action.dart';
import '../../telemetry/action_scope/failure.dart';

extension ScreenShareStop on ScreenShareController {
  Future<void> stopScreenShare() {
    qualityIntentRevision++;
    pendingQualityUpdate = null;
    final previous = closing;
    if (previous != null) return previous;
    notice = null;
    adaptation.invalidate();
    captureRestartRequired = false;
    final operation = closeCapture(++revision);
    closing = operation;
    return operation.whenComplete(() {
      if (identical(closing, operation)) closing = null;
    });
  }

  Future<void> closeCapture(int expected) async {
    ActionScope.current?.step('stop');
    final room = readRoom();
    final pending = starting;
    final wasIdle = phase == ScreenSharePhase.idle;
    final track = activeTrack;
    descriptor.stop();
    activeTrack = null;
    sourceDimensions = null;
    capturedContentVisibility.track(null);
    // A failed unpublish must not keep the local capture or Android service alive.
    // Finish each independent release and report the first failure to the caller.
    Object? firstFailure;
    Future<void> release(Future<void> Function() action) async {
      try {
        await action();
      } catch (cause) {
        firstFailure ??= cause;
      }
    }

    phase = ScreenSharePhase.stopping;
    await release(stopSampling);
    changed();
    if (pending != null) await release(() => pending);
    if (room != null && !wasIdle && !retryBackgroundOnly) {
      await release(() => driver.stop(room));
    }
    if (track != null) {
      await release(() async {
        try {
          await track.stop();
        } catch (cause) {
          firstFailure ??= cause;
          await track.stop();
        }
      });
    }
    try {
      await driver.disableBackground();
      backgroundStopPending = retryBackgroundOnly = false;
    } catch (cause) {
      backgroundStopPending = true;
      retryBackgroundOnly = firstFailure == null;
      firstFailure ??= cause;
    }
    final cause = firstFailure;
    if (cause == null) {
      if (expected != revision) return;
      phase = ScreenSharePhase.idle;
      error = null;
    } else {
      final failure = failureOutcome(cause);
      ActionScope.current?.finish(
        failure.outcome,
        reason: failure.reason == 'network' ? 'dependency' : failure.reason,
      );
      if (expected != revision) return;
      phase = ScreenSharePhase.error;
      error = backgroundStopPending
          ? backgroundStopMessage
          : 'Не удалось подтвердить остановку демонстрации. Проверьте состояние показа перед новым запуском.';
    }
    changed();
  }
}
