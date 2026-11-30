import 'dart:async';
import 'dart:convert';

import 'package:boohtacord_desktop/src/core/http/transport.dart';
import 'package:boohtacord_desktop/src/features/voice/leases/api.dart';
import 'package:flutter_secure_storage/flutter_secure_storage.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:http/http.dart' as http;

class HangingAcquire extends http.BaseClient {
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
  test('stalled lease creation aborts without enabling transfer', () async {
    FlutterSecureStorage.setMockInitialValues({});
    final client = HangingAcquire();
    addTearDown(client.close);
    final transport = ApiTransport(client: client);
    transport.session.baseUrl = 'https://fixture.example.test/api/v1';
    final operation = VoiceLeasesApi(transport).voiceCredential(
      'voice-1',
      acquisitionTimeout: const Duration(milliseconds: 100),
    );
    final failure = expectLater(operation, throwsA(isA<TimeoutException>()));
    final request = await client.received.future.timeout(
      const Duration(seconds: 2),
    );
    expect(request.method, 'POST');
    expect(request.url.path, '/api/v1/voice/channels/voice-1/leases');
    expect(jsonDecode(utf8.decode(request.bodyBytes)), {'transfer': false});
    await failure;
    await client.aborted.future.timeout(const Duration(seconds: 2));
  });
}
