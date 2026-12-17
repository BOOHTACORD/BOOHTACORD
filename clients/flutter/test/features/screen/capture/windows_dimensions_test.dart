import 'package:boohtacord_desktop/src/features/screen/capture/confirmed_dimensions.dart';
import 'package:flutter/foundation.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:livekit_client/livekit_client.dart'
    show LocalVideoTrack, VideoDimensions;

import 'confirmed_dimensions_test.dart' show Track;

void main() {
  test(
    'Windows missing thumbnail uses observed frame, existing choice stays',
    () async {
      var reads = 0;
      Future<VideoDimensions?> observe(LocalVideoTrack _) async {
        reads++;
        return const VideoDimensions(1920, 1246);
      }

      Future<VideoDimensions?> resolve(
        Track track,
        VideoDimensions? selected,
      ) => resolveScreenPublishDimensions(
        track,
        platform: TargetPlatform.windows,
        selectedDimensions: selected,
        isCurrent: () => true,
        readWindowsFrame: observe,
      );
      expect(await resolve(Track(), null), const VideoDimensions(1920, 1246));
      expect(
        await resolve(Track(), const VideoDimensions(800, 600)),
        const VideoDimensions(800, 600),
      );
      expect(
        await resolve(Track({'width': 1280, 'height': 720}), null),
        const VideoDimensions(1280, 720),
      );
      expect(reads, 1);
    },
  );
  test('unknown Windows frame does not publish an unbounded profile', () async {
    await expectLater(
      resolveScreenPublishDimensions(
        Track(),
        platform: TargetPlatform.windows,
        selectedDimensions: null,
        isCurrent: () => true,
        readWindowsFrame: (_) async => null,
      ),
      throwsStateError,
    );
  });
  test(
    'explicit cancellation prevents a late frame from being accepted',
    () async {
      var current = true;
      expect(
        await resolveScreenPublishDimensions(
          Track(),
          platform: TargetPlatform.windows,
          selectedDimensions: null,
          isCurrent: () => current,
          readWindowsFrame: (_) async {
            current = false;
            return const VideoDimensions(1920, 1246);
          },
        ),
        isNull,
      );
    },
  );
}
