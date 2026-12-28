import 'dart:async';
import 'dart:collection';

import 'package:boohtacord_desktop/src/app_state.dart';
import 'package:boohtacord_desktop/src/models.dart';
import 'package:boohtacord_desktop/src/services/api_client.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:livekit_client/livekit_client.dart' as lk;

const id = '11111111-1111-4111-8111-111111111111';

class Publication extends Fake
    implements lk.RemoteTrackPublication<lk.RemoteVideoTrack> {
  @override
  String sid = 'one';
  @override
  String get name => 'screenshare-1080p-60fps';
  @override
  bool get muted => false;
  @override
  lk.TrackSource get source => lk.TrackSource.screenShareVideo;
}

class Peer extends Fake implements lk.RemoteParticipant {
  @override
  String get sid => 'session';
  @override
  String get identity => 'streamer';
  @override
  String get name => 'Борис';
  @override
  String get metadata => 'account:$id';
  @override
  bool get isSpeaking => false;
  @override
  UnmodifiableMapView<String, String> get attributes => UnmodifiableMapView({});
  @override
  Never? getTrackPublicationBySource(lk.TrackSource source) => null;
  @override
  final videoTrackPublications = [Publication()];
}

class TestApi extends ApiClient {
  final kicks = <Completer<int>>[];
  @override
  Future<int> kickAdminVoiceParticipant(String accountId) {
    expect(accountId, id);
    kicks.add(Completer<int>());
    return kicks.last.future;
  }

  @override
  Future<GuildMember> memberProfile(String accountId) async => GuildMember(
    id: accountId,
    login: 'peer',
    displayName: 'Борис',
    role: 'MEMBER',
    presence: MemberPresence.online,
  );
}

class TestState extends AppState {
  TestState(super.api) {
    user = const SessionUser(accountId: 'owner', role: 'ADMINISTRATOR');
  }
  @override
  final members = <GuildMember>[];
  Peer? peer = Peer();
  @override
  lk.RemoteParticipant? voiceParticipantForAccount(String account) =>
      account == id ? peer : null;
  @override
  int? participantVolume(lk.RemoteParticipant participant) => 75;
  @override
  GuildChannel? get voiceChannel => const GuildChannel(
    id: 'room',
    name: 'Room',
    kind: ChannelKind.voice,
    admissionClosed: false,
  );
}
