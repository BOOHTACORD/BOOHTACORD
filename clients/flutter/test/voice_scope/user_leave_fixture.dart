import 'package:boohtacord_desktop/src/app_state.dart';
import 'package:boohtacord_desktop/src/services/api_client.dart';
import 'package:flutter_secure_storage/flutter_secure_storage.dart';
import 'package:http/http.dart' as http;
import 'package:http/testing.dart';
import 'package:livekit_client/livekit_client.dart' as lk;
import 'package:shared_preferences/shared_preferences.dart';

import '../support/voice_attempt_fixture.dart';
import 'api.dart' show channel;
import 'pending_room_fake.dart';

class LeaveParticipant extends PendingMicrophone {
  String _sid = 'PA_test-session_1';
  @override
  String get sid => _sid;
  @override
  set sid(String value) => _sid = value;
}

class LeaveRoom extends PendingVoiceRoom {
  final participant = LeaveParticipant();
  @override
  LeaveParticipant get localParticipant => participant;
  @override
  lk.ConnectionState connectionState = lk.ConnectionState.connected;
  @override
  Future<void> disconnect() async {
    participant.sid = '';
    await super.disconnect();
  }
}

class LeaveFixture {
  LeaveFixture() {
    SharedPreferences.setMockInitialValues({});
    FlutterSecureStorage.setMockInitialValues({});
    final api = ApiClient(
      client: MockClient((request) async {
        if (request.method == 'DELETE') {
          releases.add(request);
        }
        if (request.method == 'POST') return http.Response('', 403);
        return http.Response('', 204);
      }),
    );
    api.transport.session.baseUrl = 'https://fixture.invalid/api/v1';
    state = AppState(api);
    state.voiceAttemptFixture
      ..room = room
      ..voiceChannel = channel
      ..leaseId = 'lease'
      ..voicePhase = VoicePhase.connected;
  }
  late final AppState state;
  final room = LeaveRoom();
  final releases = <http.Request>[];
  static const header = 'X-Voice-Leave-Participant';
  bool get marked => releases.single.headers[header] == 'PA_test-session_1';
  bool get unmarked => !releases.single.headers.containsKey(header);

  Future<void> dispose() async {
    state.dispose();
    await room.events.dispose();
  }
}
