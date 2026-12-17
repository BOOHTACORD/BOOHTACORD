import 'package:boohtacord_desktop/src/features/screen/capture/windows_frame_dimensions.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:flutter_webrtc/flutter_webrtc.dart' as rtc;
import 'package:flutter_webrtc/src/native/media_stream_impl.dart';
import 'package:livekit_client/livekit_client.dart' show VideoDimensions;

import 'confirmed_dimensions_test.dart' show Track;

class CaptureTrack extends Track {
  @override
  final mediaStream = MediaStreamNative('owned-stream', 'local');
}

class FrameRenderer extends rtc.RTCVideoRenderer {
  FrameRenderer(this.frameWidth, this.frameHeight);
  final int frameWidth, frameHeight;
  bool initialized = false, disposed = false;
  String? attachedTrack;
  @override
  Future<void> initialize() async => initialized = true;
  @override
  Future<void> setSrcObject({rtc.MediaStream? stream, String? trackId}) async {
    expect(initialized, isTrue);
    expect(stream?.id, 'owned-stream');
    attachedTrack = trackId;
    onResize?.call();
  }

  @override
  int get videoWidth => frameWidth;
  @override
  int get videoHeight => frameHeight;
  @override
  Future<void> dispose() async {
    await super.dispose();
    disposed = true;
  }
}

void main() {
  test(
    'actual frame size is measured on the exact capture and disposed',
    () async {
      final renderer = FrameRenderer(1920, 1246);
      final size = await readWindowsCaptureFrameDimensions(
        CaptureTrack(),
        renderer: renderer,
      );
      expect(renderer.attachedTrack, 'owned-screen');
      expect(size, const VideoDimensions(1920, 1246));
      expect(renderer.disposed, isTrue);
      expect(renderer.onResize, isNull);
    },
  );
  test('missing first frame times out and releases the renderer', () async {
    final renderer = FrameRenderer(0, 0);
    expect(
      await readWindowsCaptureFrameDimensions(
        CaptureTrack(),
        renderer: renderer,
        timeout: const Duration(milliseconds: 5),
      ),
      isNull,
    );
    expect(renderer.disposed, isTrue);
  });
}
