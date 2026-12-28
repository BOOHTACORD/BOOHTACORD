import 'dart:collection';

import 'package:boohtacord_desktop/src/app_state.dart';
import 'package:boohtacord_desktop/src/services/api_client.dart';
import 'package:boohtacord_desktop/src/services/voice_volume_preferences.dart';
import 'package:flutter/services.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:flutter_webrtc/flutter_webrtc.dart' as rtc;
import 'package:livekit_client/livekit_client.dart' as lk;

import 'support/voice_attempt_fixture.dart';

class _Media extends Fake implements rtc.MediaStreamTrack {
  @override
  String get kind => 'audio';
  @override
  String get id => 'mic-fixture';
}

class _Track extends Fake implements lk.RemoteAudioTrack {
  @override
  final mediaStreamTrack = _Media();
}

class _Publication extends Fake
    implements lk.RemoteTrackPublication<lk.RemoteAudioTrack> {
  _Publication(this.source);
  @override
  final lk.TrackSource source;
  @override
  final track = _Track();
}

class _Peer extends Fake implements lk.RemoteParticipant {
  @override
  String get identity => 'identity';
  @override
  String get metadata => 'account:peer';
  @override
  final audioTrackPublications = [
    _Publication(lk.TrackSource.microphone),
    _Publication(lk.TrackSource.screenShareAudio),
  ];
}

class _Room extends Fake implements lk.Room {
  final people = <String, lk.RemoteParticipant>{};
  @override
  UnmodifiableMapView<String, lk.RemoteParticipant> get remoteParticipants =>
      UnmodifiableMapView(people);
}

void main() {
  testWidgets('a stale voice control cannot change a replacement track', (
    t,
  ) async {
    final state = AppState(ApiClient());
    final room = _Room();
    final peer = _Peer();
    room.people[peer.identity] = peer;
    state.voiceAttemptFixture.room = room;
    final prefs = VoiceVolumePreferences(
      null,
      'owner',
      origin: 'https://guild.example',
    );
    state.voice.voiceVolumePreferences = prefs;
    addTearDown(() {
      state.voiceAttemptFixture.room = null;
      state.dispose();
    });
    const channel = MethodChannel('FlutterWebRTC.Method');
    final messenger =
        TestDefaultBinaryMessengerBinding.instance.defaultBinaryMessenger;
    final calls = <MethodCall>[];
    messenger.setMockMethodCallHandler(channel, (call) async {
      if (call.method != 'initialize') calls.add(call);
      return null;
    });
    addTearDown(() => messenger.setMockMethodCallHandler(channel, null));
    final change = state.bindParticipantVolume(peer, 'peer');
    for (final gain in [135, 0, 135, 100]) {
      change(gain);
      await t.pump(const Duration(milliseconds: 300));
    }
    expect(state.voiceVolumeWarning, contains('до выхода'));
    room.people[peer.identity] = _Peer();
    change(10);
    await t.pump(const Duration(milliseconds: 300));
    expect(prefs.participant('peer'), 100);
    expect(calls.map((c) => c.method), everyElement('setVolume'));
    expect(
      calls.map((c) => c.arguments['trackId']),
      everyElement('mic-fixture'),
    );
    expect(calls.map((c) => c.arguments['volume']), [1.35, 0, 1.35, 1]);
  });
}
