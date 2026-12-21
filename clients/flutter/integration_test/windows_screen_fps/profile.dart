import 'dart:io';

import 'package:flutter_webrtc/flutter_webrtc.dart' as rtc;
import 'package:livekit_client/livekit_client.dart';
import 'package:boohtacord_desktop/src/features/screen/profile/quality.dart';

import 'pair.dart';
import 'sample.dart';
import 'sfu_pair.dart';

Future<Map<String, dynamic>> probeProfile(
  rtc.DesktopCapturerSource source,
  int fps, {
  int resolution = 720,
}) async {
  final quality = ScreenShareQuality(resolution: resolution, frameRate: fps);
  final track = await LocalVideoTrack.createScreenShareTrack(
    ScreenShareCaptureOptions(
      sourceId: source.id,
      maxFrameRate: fps.toDouble(),
      params: quality.parameters,
    ),
  );
  FpsPair? pair;
  try {
    pair = await FpsPair.create(
      track.mediaStreamTrack,
      track.mediaStream,
      quality.parameters.encoding!.toRTCRtpEncoding(),
    );
    final sample = await measure(pair, fps);
    final previewDirectory =
        Platform.environment['BOOHTACORD_FPS_PREVIEW_DIRECTORY'];
    if (previewDirectory != null) {
      final directory = await Directory(previewDirectory)
          .createTemp('fps-preview-');
      final frame = File('${directory.path}/frame.png');
      try {
        final watch = Stopwatch()..start();
        await rtc.WebRTC.invokeMethod<void, Object?>('captureFrame', {
          'trackId': track.mediaStreamTrack.id,
          'path': frame.path,
        }).timeout(const Duration(seconds: 5));
        final bytes = await frame.readAsBytes();
        if (bytes.length < 8 ||
            bytes[0] != 137 ||
            bytes[1] != 80 ||
            bytes[2] != 78 ||
            bytes[3] != 71) {
          throw StateError('Expected owned PNG preview');
        }
        sample['preview_bytes'] = bytes.length;
        sample['preview_capture_ms'] = watch.elapsedMilliseconds;
      } finally {
        if (await frame.exists()) await frame.delete();
        await directory.delete();
      }
    }
    return {
      ...sample,
      'transport': 'direct-peer',
      'requested_resolution': resolution,
    };
  } finally {
    await pair?.close();
    await track.stop();
  }
}

Future<void> probeSfuSequence(
  rtc.DesktopCapturerSource source,
  String url,
  Future<void> Function(Map<String, dynamic>) report, {
  int resolution = 720,
  List<int> profiles = const [15, 30, 60, 15],
}) async {
  final low = ScreenShareQuality(
    resolution: resolution,
    frameRate: profiles.first,
  );
  final track = await LocalVideoTrack.createScreenShareTrack(
    ScreenShareCaptureOptions(
      sourceId: source.id,
      maxFrameRate: low.frameRate.toDouble(),
      params: low.parameters,
    ),
  );
  SfuFpsPair? pair;
  try {
    pair = await SfuFpsPair.create(track, low, url);
    for (var index = 0; index < profiles.length; index++) {
      final fps = profiles[index];
      final restart = index > 0 && profiles[index - 1] != fps;
      if (restart) {
        await pair.changeProfile(
          ScreenShareQuality(resolution: resolution, frameRate: fps),
        );
      }
      final sample = await pair.measure(fps);
      await report({
        ...sample,
        'transport': 'livekit',
        'controller_restart': restart,
        'requested_resolution': resolution,
        'room_connected':
            pair.publisher.connectionState == ConnectionState.connected,
      });
    }
  } finally {
    await pair?.close();
    await track.stop();
  }
}
