import 'package:flutter_test/flutter_test.dart';
import 'package:livekit_client/livekit_client.dart' as lk;

import '../../integration_test/windows_microphone_probe/continuity.dart';

void main() {
  test('gain windows require one uninterrupted publication series', () {
    final participant = Object();
    final publication = Object();
    final track = Object();
    final media = Object();
    ProbeSource source(Object ref) => (
      participant: participant,
      publication: publication,
      track: track,
      media: ref,
      participantSid: 'p',
      publicationSid: 'pub',
      id: 'same',
    );
    final original = {'local': source(media)};
    final series = ProbeContinuity();
    series.check(original);
    series.check({'local': source(media)});
    expect(() => series.check({'local': source(Object())}), throwsStateError);
    expect(() => series.check(original), throwsStateError);
    final reconnect = ProbeContinuity();
    reconnect.check(original);
    reconnect.onEvent(const lk.RoomReconnectedEvent());
    expect(() => reconnect.check(original), throwsStateError);
    final fresh = ProbeContinuity();
    fresh.check(original);
  });
}
