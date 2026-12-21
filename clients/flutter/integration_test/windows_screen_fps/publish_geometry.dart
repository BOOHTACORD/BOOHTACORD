import 'package:flutter/foundation.dart';
import 'package:livekit_client/livekit_client.dart';
import 'package:boohtacord_desktop/src/features/screen/capture/confirmed_dimensions.dart';
import 'package:boohtacord_desktop/src/features/screen/capture/driver.dart';
import 'package:boohtacord_desktop/src/features/screen/profile/quality.dart';

// Match the normal Windows publish boundary instead of testing an unbounded
// source when track settings do not expose the selected window geometry.
Future<VideoDimensions?> publishFpsTrack(
  LocalVideoTrack track,
  Room room,
  ScreenShareQuality quality,
) async {
  final dimensions = await resolveScreenPublishDimensions(
    track,
    platform: defaultTargetPlatform,
    selectedDimensions: null,
    isCurrent: () => room.connectionState == ConnectionState.connected,
  );
  await NativeScreenShareDriver().publish(room, track, quality, dimensions);
  return dimensions;
}
