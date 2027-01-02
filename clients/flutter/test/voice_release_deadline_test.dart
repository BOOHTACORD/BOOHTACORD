import 'dart:async';

import 'package:boohtacord_desktop/src/core/http/transport.dart';
import 'package:boohtacord_desktop/src/core/http/api_failure.dart';
import 'package:boohtacord_desktop/src/features/voice/leases/api.dart';
import 'package:flutter_secure_storage/flutter_secure_storage.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:http/http.dart' as http;
import 'package:http/testing.dart';

class HangingRelease extends http.BaseClient {
  final received = Completer<http.AbortableRequest>();
  final aborted = Completer<void>();
  @override
  Future<http.StreamedResponse> send(http.BaseRequest request) async {
    final value = request as http.AbortableRequest;
    received.complete(value);
    await value.abortTrigger;
    aborted.complete();
    throw http.RequestAbortedException(value.url);
  }
}

void main() {
  TestWidgetsFlutterBinding.ensureInitialized();
  test(
    'only validated participant SIDs accompany a voluntary release',
    () async {
      FlutterSecureStorage.setMockInitialValues({});
      final requests = <http.Request>[];
      final client = MockClient((request) async {
        requests.add(request);
        return http.Response('', 204);
      });
      addTearDown(client.close);
      final transport = ApiTransport(client: client);
      transport.session.baseUrl = 'https://fixture.invalid/api/v1';
      final api = VoiceLeasesApi(transport);
      const header = 'X-Voice-Leave-Participant';
      for (final sid in ['PA_a', 'PA_${'x' * 64}', 'PA_X8_-']) {
        await api.releaseVoice('lease', participantSid: sid);
        expect(requests.last.headers[header] == sid, isTrue);
        expect(
          requests.last.headers.containsKey('X-Voice-Recovery-Channel'),
          isFalse,
        );
      }
      for (final sid in [
        null,
        '',
        'PA_',
        'identity',
        'PA_x\n',
        'PA_${'a' * 65}',
        'PA_x:y',
      ]) {
        await api.releaseVoice('lease', participantSid: sid);
        expect(requests.last.headers.containsKey(header), isFalse);
      }
      expect(requests, hasLength(10));
      expect(
        requests.every((r) => r.method == 'DELETE' && r.body.isEmpty),
        isTrue,
      );
    },
  );
  test('successful and rejected releases preserve HTTP outcomes', () async {
    FlutterSecureStorage.setMockInitialValues({});
    var count = 0;
    final client = MockClient((request) async {
      expect(request.method, 'DELETE');
      expect(request.url.path, '/api/v1/voice/leases/old-lease');
      return http.Response('', ++count == 1 ? 204 : 403);
    });
    addTearDown(client.close);
    final transport = ApiTransport(client: client);
    transport.session.baseUrl = 'https://fixture.example.test/api/v1';
    final api = VoiceLeasesApi(transport);
    await api.releaseVoice('old-lease');
    await expectLater(
      api.releaseVoice('old-lease'),
      throwsA(isA<ApiFailure>().having((e) => e.status, 'status', 403)),
    );
    expect(count, 2);
  });
  test(
    'a stalled release aborts its underlying HTTP request at the deadline',
    () async {
      FlutterSecureStorage.setMockInitialValues({
        'boohtacord_session_cookie:https://fixture.example.test:443':
            'session=fixture',
      });
      final client = HangingRelease();
      final transport = ApiTransport(client: client);
      transport.session.baseUrl = 'https://fixture.example.test/api/v1';
      addTearDown(client.close);
      final operation = VoiceLeasesApi(
        transport,
      ).releaseVoice('old-lease', timeout: const Duration(milliseconds: 100));
      final failure = expectLater(operation, throwsA(isA<TimeoutException>()));
      final request = await client.received.future.timeout(
        const Duration(seconds: 2),
      );
      expect(request.method, 'DELETE');
      expect(request.url.path, '/api/v1/voice/leases/old-lease');
      expect(request.headers['cookie'], 'session=fixture');
      await failure;
      await client.aborted.future.timeout(const Duration(seconds: 2));
    },
  );
}
