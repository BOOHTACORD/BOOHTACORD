import 'dart:convert';

import 'package:boohtacord_desktop/src/core/http/transport.dart';
import 'package:boohtacord_desktop/src/features/voice/leases/api.dart';
import 'package:flutter_secure_storage/flutter_secure_storage.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:http/http.dart' as http;
import 'package:http/testing.dart';

void main() {
  TestWidgetsFlutterBinding.ensureInitialized();
  test(
    'recovery uses the same intent and cancels it on the exact channel',
    () async {
      FlutterSecureStorage.setMockInitialValues({});
      final requests = <http.Request>[];
      final client = MockClient((request) async {
        requests.add(request);
        if (request.method == 'DELETE') {
          return http.Response(
            '',
            204,
            headers: {'X-Voice-Recovery-Cancelled': '1'},
          );
        }
        if (request.url.path.endsWith('/credential')) {
          return http.Response(
            jsonEncode({'url': 'wss://example.test', 'token': 'synthetic'}),
            200,
          );
        }
        return http.Response(jsonEncode({'id': 'intent-1'}), 201);
      });
      addTearDown(client.close);
      final transport = ApiTransport(client: client);
      transport.session.baseUrl = 'https://fixture.example.test/api/v1';
      final api = VoiceLeasesApi(transport);
      await api.voiceCredential('voice-1', intentId: 'intent-1');
      await api.cancelRecoveryIntent('intent-1', 'voice-1');
      expect(requests[0].headers['x-voice-recovery-intent'], 'intent-1');
      expect(jsonDecode(requests[0].body), {'transfer': false});
      expect(requests[2].headers['x-voice-recovery-channel'], 'voice-1');
    },
  );
}
