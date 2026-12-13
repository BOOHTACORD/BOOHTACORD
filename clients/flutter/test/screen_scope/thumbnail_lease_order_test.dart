import 'dart:async';
import 'dart:convert';

import 'package:boohtacord_desktop/src/core/session/scope.dart';
import 'package:boohtacord_desktop/src/features/screen/thumbnail_state/controller.dart';
import 'package:boohtacord_desktop/src/features/voice/screen_preview/client.dart';
import 'package:boohtacord_desktop/src/features/voice/screen_preview/uploader.dart';
import 'package:boohtacord_desktop/src/services/api_client.dart';
import 'package:boohtacord_desktop/src/services/screen_thumbnail.dart';
import 'package:flutter_secure_storage/flutter_secure_storage.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:http/http.dart' as http;
import 'package:http/testing.dart';

import 'fakes.dart';

void main() {
  TestWidgetsFlutterBinding.ensureInitialized();

  test(
    'a superseded lease cannot begin preview after shared cleanup',
    () async {
      const original = '11111111-1111-4111-8111-111111111111';
      const stale = '22222222-2222-4222-8222-222222222222';
      const current = '33333333-3333-4333-8333-333333333333';
      const generation = '44444444-4444-4444-8444-444444444444';
      FlutterSecureStorage.setMockInitialValues({
        'boohtacord_session_cookie:https://v.bootybay.ru:443':
            'session=preview-test',
      });
      final deleteStarted = Completer<void>();
      final allowDelete = Completer<void>();
      final starts = <String>[];
      final api = ApiClient(
        client: MockClient((request) async {
          final lease = request.url.pathSegments[4];
          if (request.method == 'POST') {
            starts.add(lease);
            return http.Response(
              jsonEncode({'schema_version': 1, 'generation_id': generation}),
              201,
            );
          }
          if (request.method == 'DELETE' && lease == original) {
            deleteStarted.complete();
            await allowDelete.future;
          }
          return http.Response('', 204);
        }),
      );
      final room = FakeScreenRoom();
      final owner = ScreenThumbnailController(
        SessionScope(),
        readRoom: () => room,
        isSharing: () => true,
        thumbnails: {},
        queue: ScreenThumbnailCaptureQueue(),
        changed: () {},
        previewUploader: LatestScreenPreviewUploader(
          ScreenPreviewClient(api.transport),
        ),
      )..track = FakeScreenTrack();
      addTearDown(() async {
        if (!allowDelete.isCompleted) allowDelete.complete();
        await owner.stop();
        api.transport.raw.close();
      });

      await owner.changeLease(original);
      final previous = owner.changeLease(stale);
      await deleteStarted.future.timeout(const Duration(seconds: 2));
      final latest = owner.changeLease(current);
      allowDelete.complete();
      await Future.wait([previous, latest]);

      expect(starts, [original, current]);
    },
  );
}
