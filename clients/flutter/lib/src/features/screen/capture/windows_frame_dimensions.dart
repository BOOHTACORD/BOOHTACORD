import 'dart:async';

import 'package:flutter_webrtc/flutter_webrtc.dart' as rtc;
import 'package:livekit_client/livekit_client.dart';

/// Observe the first captured frame when Windows does not provide a thumbnail
/// or track settings. The temporary renderer is never presented or persisted.
Future<VideoDimensions?> readWindowsCaptureFrameDimensions(
  LocalVideoTrack track, {
  rtc.RTCVideoRenderer? renderer,
  Duration timeout = const Duration(seconds: 3),
}) async {
  final probe = renderer ?? rtc.RTCVideoRenderer();
  final measured = Completer<VideoDimensions?>();
  void observe() {
    final width = probe.videoWidth, height = probe.videoHeight;
    if (!measured.isCompleted && width >= 2 && height >= 2) {
      measured.complete(VideoDimensions(width, height));
    }
  }

  try {
    await probe.initialize();
    probe.onResize = observe;
    await probe.setSrcObject(
      stream: track.mediaStream,
      trackId: track.mediaStreamTrack.id,
    );
    observe();
    return await measured.future.timeout(timeout, onTimeout: () => null);
  } finally {
    probe.onResize = null;
    await probe.dispose();
  }
}
