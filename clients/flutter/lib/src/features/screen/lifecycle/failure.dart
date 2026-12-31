import 'package:flutter/foundation.dart';
import 'package:livekit_client/livekit_client.dart';

import '../../../services/screen_share_diagnostics.dart';
import '../../telemetry/action_scope/action.dart';
import '../../telemetry/action_scope/failure.dart';
import 'controller.dart';
import '../capture/cancelled.dart';

extension ScreenFailurePresentation on ScreenShareController {
  Future<void> reportCaptureFailure(
    Object cause,
    bool publishing,
    LocalVideoTrack? pending,
    Room room,
    bool Function() active, {
    required VoidCallback onCancelled,
  }) async {
    final cancelled =
        !publishing &&
        (cause is ScreenCaptureCancelled ||
            failureOutcome(cause).outcome == 'cancelled');
    final failure = cancelled
        ? (outcome: 'cancelled', reason: 'disposed')
        : failureOutcome(cause);
    ActionScope.current?.finish(
      failure.outcome,
      reason: failure.reason == 'network' ? 'dependency' : failure.reason,
    );
    logScreenShareDiagnostic(
      publishing
          ? ScreenShareDiagnosticEvent.publishFailed
          : ScreenShareDiagnosticEvent.captureFailed,
      platform: defaultTargetPlatform,
      trackEnabled: screenShareTrackEnabled(pending),
      localScreenPublications: screenShareLocalPublicationCount(room),
      errorType: cause.runtimeType.toString(),
    );
    if (active()) {
      await stopSampling();
      if (!active()) return;
      if (cancelled) onCancelled();
      notice = cancelled
          ? 'Выбор источника отменён. Откройте демонстрацию снова, когда будете готовы.'
          : null;
      phase = cancelled ? ScreenSharePhase.idle : ScreenSharePhase.error;
      error = cancelled
          ? null
          : 'Не удалось начать демонстрацию экрана. ${screenShareFailureDetail(cause)}';
      changed();
    }
  }
}
