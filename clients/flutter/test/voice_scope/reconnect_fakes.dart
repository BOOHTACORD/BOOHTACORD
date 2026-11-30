import 'dart:async';
import 'dart:collection';

import 'package:livekit_client/livekit_client.dart';

import 'fakes.dart';

class DelayedPublication implements RemoteTrackPublication<RemoteAudioTrack> {
  final started = Completer<void>();
  final finished = Completer<void>();
  @override
  TrackSource get source => TrackSource.microphone;
  @override
  bool get subscribed => false;
  @override
  Future<void> subscribe() {
    if (!started.isCompleted) started.complete();
    return finished.future;
  }

  @override
  dynamic noSuchMethod(Invocation invocation) => super.noSuchMethod(invocation);
}

class RemoteWithDelayedSubscription implements RemoteParticipant {
  RemoteWithDelayedSubscription(this.publication);
  final DelayedPublication publication;
  @override
  String get identity => 'synthetic-participant';
  @override
  Map<String, RemoteTrackPublication> get trackPublications => {
    'mic': publication,
  };
  @override
  List<RemoteTrackPublication<RemoteVideoTrack>> get videoTrackPublications =>
      [];
  @override
  dynamic noSuchMethod(Invocation invocation) => super.noSuchMethod(invocation);
}

class RoomWithDelayedSubscription extends PendingVoiceRoom {
  RoomWithDelayedSubscription(this.participant);
  final RemoteWithDelayedSubscription participant;
  @override
  UnmodifiableMapView<String, RemoteParticipant> get remoteParticipants =>
      UnmodifiableMapView({'synthetic-participant': participant});
}
