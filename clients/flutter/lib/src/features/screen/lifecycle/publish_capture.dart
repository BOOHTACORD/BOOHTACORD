import 'package:flutter/foundation.dart';
import 'package:livekit_client/livekit_client.dart';

import '../../../core/session/scope.dart';
import '../../../services/screen_share_diagnostics.dart';
import '../../telemetry/action_scope/action.dart';
import 'controller.dart';
import 'failure.dart';

import '../capture/confirmed_dimensions.dart';

extension ScreenShareCapturePublish on ScreenShareController {
  Future<void> publishCapture(
    Room room,
    SessionTicket ticket,
    int expected,
    String? sourceId,
    VideoDimensions? dimensions,
    bool captureScreenAudio, {
    required VoidCallback onCancelled,
  }) async {
    bool active() => current(ticket, expected, room);
    LocalVideoTrack? pending;
    var publishing = false;
    try {
      logScreenShareDiagnostic(
        ScreenShareDiagnosticEvent.captureRequested,
        platform: defaultTargetPlatform,
      );
      await driver.prepare(active);
      if (!active()) return;
      logScreenShareDiagnostic(
        ScreenShareDiagnosticEvent.capturePrepared,
        platform: defaultTargetPlatform,
      );
      ActionScope.current?.step('select');
      final capturePlan = quality.capturePlan(defaultTargetPlatform);
      pending = await driver.capture(
        ScreenShareCaptureOptions(
          sourceId: sourceId,
          captureScreenAudio: captureScreenAudio,
          maxFrameRate: capturePlan.requestedMaxFrameRate.toDouble(),
          params: capturePlan.requestedParameters,
        ),
      );
      if (!active()) return;
      logScreenShareDiagnostic(
        ScreenShareDiagnosticEvent.captureCreated,
        platform: defaultTargetPlatform,
        trackEnabled: screenShareTrackEnabled(pending),
      );
      final publishDimensions = await resolveScreenPublishDimensions(
        pending,
        platform: defaultTargetPlatform,
        selectedDimensions: dimensions,
        isCurrent: active,
        readSnapshot: captureSnapshotReader,
      );
      if (!active()) return;
      if (defaultTargetPlatform == TargetPlatform.windows &&
          dimensions == null) {
        sourceDimensions = publishDimensions;
      }
      publishing = true;
      logScreenShareDiagnostic(
        ScreenShareDiagnosticEvent.publishStarted,
        platform: defaultTargetPlatform,
        trackEnabled: screenShareTrackEnabled(pending),
        localScreenPublications: screenShareLocalPublicationCount(room),
      );
      ActionScope.current?.step('publish');
      await driver.publish(room, pending, quality, publishDimensions);
      if (!active()) return;
      logScreenShareDiagnostic(
        ScreenShareDiagnosticEvent.publishCompleted,
        platform: defaultTargetPlatform,
        trackEnabled: screenShareTrackEnabled(pending),
        localScreenPublications: screenShareLocalPublicationCount(room),
      );
      published(room, pending);
      pending = null;
    } catch (cause) {
      await reportCaptureFailure(
        cause,
        publishing,
        pending,
        room,
        active,
        onCancelled: onCancelled,
      );
    } finally {
      if (pending != null) {
        try {
          await driver.discard(room, pending);
        } catch (_) {}
      }
      if (!active() || phase != ScreenSharePhase.sharing) {
        try {
          await driver.disableBackground();
        } catch (_) {
          // A concurrent stop waits for this attempt and owns its own cleanup.
          if (active()) {
            backgroundStopPending = retryBackgroundOnly = true;
            phase = ScreenSharePhase.error;
            notice = null;
            error = backgroundStopMessage;
            changed();
          }
        }
      }
    }
  }
}
