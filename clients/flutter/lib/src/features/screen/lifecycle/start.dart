import 'package:livekit_client/livekit_client.dart';

import '../../../services/screen_share_quality.dart';
import '../profile/content_mode.dart';
import 'controller.dart';
import 'publish_capture.dart';

extension ScreenShareStart on ScreenShareController {
  Future<void> startScreenShare({
    String? sourceId,
    ScreenShareQuality? quality,
    ScreenShareContentMode? contentMode,
    VideoDimensions? sourceDimensions,
    bool captureScreenAudio = false,
    bool retainUserQuality = false,
  }) async {
    if (closing != null) qualityIntentRevision++;
    final ticket = scope.capture();
    final admitted = revision;
    await closing;
    if (disposed || !ticket.isActive || admitted != revision) return;
    if (backgroundStopPending) return;
    notice = null;
    final room = readRoom();
    if (room == null || room.localParticipant == null || !voiceReady()) {
      error = 'Подключитесь к голосовому каналу перед демонстрацией.';
      phase = ScreenSharePhase.error;
      changed();
      return;
    }
    if (starting != null || phase == ScreenSharePhase.sharing) return;
    phase = ScreenSharePhase.starting;
    error = null;
    final previousQuality = this.quality;
    final previousCeiling = userQualityCeiling;
    final previousMode = this.contentMode;
    final previousDimensions = this.sourceDimensions;
    final previousRestart = captureRestartRequired;
    this.quality = quality ?? this.quality;
    this.contentMode = contentMode ?? this.contentMode;
    if (!retainUserQuality) {
      userQualityCeiling = this.quality;
      manualQualityRevision++;
    }
    adaptation.invalidate();
    captureRestartRequired = false;
    this.sourceDimensions = sourceDimensions;
    final expected = ++revision;
    final requestedRevision = manualQualityRevision;
    final operation = publishCapture(
      room,
      ticket,
      expected,
      sourceId,
      sourceDimensions,
      captureScreenAudio,
      onCancelled: () {
        // The system picker may close after a newer quality request.
        if (manualQualityRevision != requestedRevision) return;
        this.quality = previousQuality;
        userQualityCeiling = previousCeiling;
        this.contentMode = previousMode;
        this.sourceDimensions = previousDimensions;
        captureRestartRequired = previousRestart;
      },
    );
    starting = operation;
    changed();
    try {
      await operation;
    } finally {
      if (identical(starting, operation)) starting = null;
    }
  }
}
