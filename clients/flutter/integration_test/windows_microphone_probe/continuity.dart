import 'package:livekit_client/livekit_client.dart' as lk;

// Kept only in memory for the three diagnostic windows. Never export IDs.
typedef ProbeSource = ({
  Object participant,
  String participantSid,
  Object publication,
  String publicationSid,
  Object track,
  Object media,
  String id,
});

class ProbeContinuity {
  Map<String, ProbeSource>? _initial;
  bool _changed = false;

  ProbeSource _microphone(lk.Participant participant) {
    final publication = participant.getTrackPublicationBySource(
      lk.TrackSource.microphone,
    );
    final track = publication?.track;
    final id = track?.mediaStreamTrack.id;
    if (publication == null ||
        publication.source != lk.TrackSource.microphone ||
        !publication.subscribed ||
        publication.muted ||
        track == null ||
        track.muted ||
        !track.mediaStreamTrack.enabled ||
        id == null ||
        id.isEmpty) {
      throw StateError('Expected an active published microphone');
    }
    return (
      participant: participant,
      participantSid: participant.sid,
      publication: publication,
      publicationSid: publication.sid,
      track: track,
      media: track.mediaStreamTrack,
      id: id,
    );
  }

  Map<String, String> sources(lk.Room room) {
    if (room.connectionState != lk.ConnectionState.connected ||
        room.remoteParticipants.length != 2 ||
        room.localParticipant == null) {
      throw StateError('Expected one connected publisher and two peers');
    }
    final peers = room.remoteParticipants.values.toList();
    final sources = {
      'local': _microphone(room.localParticipant!),
      'first': _microphone(peers.first),
      'second': _microphone(peers.last),
    };
    check(sources);
    return sources.map((key, source) => MapEntry(key, source.id));
  }

  void onEvent(lk.RoomEvent event) {
    if (_initial == null) return;
    if (event is lk.RoomReconnectingEvent ||
        event is lk.RoomResumingEvent ||
        event is lk.RoomReconnectedEvent ||
        event is lk.RoomDisconnectedEvent ||
        event is lk.ParticipantDisconnectedEvent ||
        event is lk.LocalTrackUnpublishedEvent ||
        event is lk.TrackUnpublishedEvent ||
        event is lk.TrackUnsubscribedEvent ||
        event is lk.TrackMutedEvent) {
      _changed = true;
    }
  }

  void check(Map<String, ProbeSource> current) {
    final initial = _initial ??= Map.unmodifiable(current);
    if (_changed ||
        initial.length != current.length ||
        initial.entries.any((e) => !_same(e.value, current[e.key]))) {
      _changed = true;
      throw StateError(
        'Microphone series interrupted. Restart the three windows.',
      );
    }
  }

  bool _same(ProbeSource a, ProbeSource? b) =>
      b != null &&
      identical(a.participant, b.participant) &&
      a.participantSid == b.participantSid &&
      identical(a.publication, b.publication) &&
      a.publicationSid == b.publicationSid &&
      identical(a.track, b.track) &&
      identical(a.media, b.media) &&
      a.id == b.id;
}
