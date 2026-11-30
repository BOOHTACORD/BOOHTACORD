import 'dart:async';
import 'dart:convert';

import 'package:boohtacord_desktop/src/core/http/api_failure.dart';
import 'package:boohtacord_desktop/src/core/http/transport.dart';
import 'package:boohtacord_desktop/src/features/voice/leases/api.dart';
import 'package:boohtacord_desktop/src/features/voice/leases/credential_failure.dart';
import 'package:flutter_secure_storage/flutter_secure_storage.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:http/http.dart' as http;
import 'package:http/testing.dart';

class _HangingCredential extends http.BaseClient {
  final aborted = Completer<void>();
  int calls = 0;
  @override
  Future<http.StreamedResponse> send(http.BaseRequest request) async {
    if (++calls == 1) {
      return http.StreamedResponse(
        Stream.value(utf8.encode('{"id":"lease-new"}')),
        201,
      );
    }
    final value = request as http.AbortableRequest;
    await value.abortTrigger;
    aborted.complete();
    throw http.RequestAbortedException(request.url);
  }
}

void main() {
  TestWidgetsFlutterBinding.ensureInitialized();
  test('successful credential returns its lease and media settings', () async {
    FlutterSecureStorage.setMockInitialValues({});
    final requests = <String>[];
    final client = MockClient((request) async {
      requests.add('${request.method} ${request.url.path}');
      if (requests.length == 1) {
        expect(jsonDecode(request.body), {'transfer': false});
        return http.Response(jsonEncode({'id': 'lease-new'}), 201);
      }
      return http.Response(
        jsonEncode({
          'url': 'wss://voice.example.test',
          'token': 'synthetic',
          'microphone_allowed': false,
        }),
        200,
      );
    });
    addTearDown(client.close);
    final transport = ApiTransport(client: client);
    transport.session.baseUrl = 'https://fixture.example.test/api/v1';
    final (lease, credential) = await VoiceLeasesApi(transport)
        .voiceCredential('voice');
    expect(lease, 'lease-new');
    expect(credential.url, 'wss://voice.example.test');
    expect(credential.microphoneAllowed, isFalse);
    expect(requests.length, 2);
  });
  test(
    'failed credential exposes the exact acquired lease and original failure',
    () async {
      FlutterSecureStorage.setMockInitialValues({});
      final requests = <String>[];
      final client = MockClient((request) async {
        requests.add('${request.method} ${request.url.path}');
        if (requests.length == 1) {
          return http.Response(jsonEncode({'id': 'lease-new'}), 201);
        }
        if (requests.length == 2) {
          return http.Response('{"error":{"code":"DOWN"}}', 503);
        }
        return http.Response('', 204);
      });
      addTearDown(client.close);
      final transport = ApiTransport(client: client);
      transport.session.baseUrl = 'https://fixture.example.test/api/v1';
      final api = VoiceLeasesApi(transport);
      await expectLater(
        api.voiceCredential('voice', transfer: false),
        throwsA(
          isA<VoiceCredentialFailure>()
              .having((e) => e.leaseId, 'lease', 'lease-new')
              .having(
                (e) => e.cause,
                'cause',
                isA<ApiFailure>().having((e) => e.status, 'status', 503),
              ),
        ),
      );
      expect(requests, [
        'POST /api/v1/voice/channels/voice/leases',
        'POST /api/v1/voice/leases/lease-new/credential',
      ]);
    },
  );
  test(
    'stalled credential request is aborted and retains its lease for cleanup',
    () async {
      FlutterSecureStorage.setMockInitialValues({});
      final client = _HangingCredential();
      addTearDown(client.close);
      final transport = ApiTransport(client: client);
      transport.session.baseUrl = 'https://fixture.example.test/api/v1';
      await expectLater(
        VoiceLeasesApi(transport).voiceCredential(
          'voice',
          credentialTimeout: const Duration(milliseconds: 100),
        ),
        throwsA(
          isA<VoiceCredentialFailure>()
              .having((e) => e.leaseId, 'lease', 'lease-new')
              .having((e) => e.cause, 'cause', isA<TimeoutException>()),
        ),
      );
      await client.aborted.future.timeout(const Duration(seconds: 2));
    },
  );
}
