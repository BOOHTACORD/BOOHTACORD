import 'package:flutter/foundation.dart';
import 'package:livekit_client/livekit_client.dart';

import '../../../core/session/scope.dart';
import '../profile/quality.dart';
import '../profile/content_mode.dart';

mixin ScreenCaptureState {
  ScreenShareQuality? userQualityCeiling;
  ScreenShareQuality get selectedQuality => userQualityCeiling ?? quality;
  String get selectedProfileId {
    final selected = selectedQuality;
    return 'P${selected.resolution}_${selected.frameRate}';
  }

  String get backgroundStopMessage =>
      'Не удалось подтвердить остановку службы демонстрации Android. '
      'Повторите остановку.';
  bool backgroundStopPending = false;
  bool retryBackgroundOnly = false;

  int manualQualityRevision = 0;
  bool captureRestartRequired = false;
  ScreenShareContentMode contentMode = ScreenShareContentMode.motion;
  ScreenShareQuality quality =
      defaultTargetPlatform == TargetPlatform.android ||
          defaultTargetPlatform == TargetPlatform.iOS
      ? ScreenShareQuality.balanced
      : ScreenShareQuality.desktopDefault;
  int revision = 0;
  int qualityIntentRevision = 0;
  ScreenShareQuality? pendingQualityUpdate;
  SessionTicket? pendingQualityTicket, pendingQualityTransportTicket;
  int pendingQualityServer = 0;
  Room? pendingQualityRoom;
  int pendingQualityLifecycleRevision = 0;
  Future<void>? qualityUpdateOperation;
}
