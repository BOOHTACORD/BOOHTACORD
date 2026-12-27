import 'dart:io';

import 'package:flutter/foundation.dart';
import 'package:flutter/services.dart';
import 'package:livekit_client/livekit_client.dart' as lk;
import 'package:boohtacord_desktop/src/app_state.dart';

const _bridge = MethodChannel('livekit_client');

String _microphone(lk.Participant participant) {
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
  return id;
}

Map<String, String> _sources(lk.Room room) {
  if (room.connectionState != lk.ConnectionState.connected ||
      room.remoteParticipants.length != 2 ||
      room.localParticipant == null) {
    throw StateError('Expected one connected publisher and two peers');
  }
  final peers = room.remoteParticipants.values.toList();
  return {
    'local': _microphone(room.localParticipant!),
    'first': _microphone(peers.first),
    'second': _microphone(peers.last),
  };
}

Future<List<Map<String, num>>> observeGain(
  AppState app,
  lk.Room room,
  String engine,
  double percent,
) async {
  if (!Platform.isWindows || !kDebugMode || app.room != room) {
    throw StateError('Expected the original Windows QA room');
  }
  await app.updateMicrophoneSettings(microphoneGainPercent: percent);
  await Future<void>.delayed(const Duration(seconds: 1));
  final ids = _sources(room);
  final before = app.noiseSuppressionRuntime;
  if (before.effectiveMode != engine ||
      app.audioProcessing.autoGainControl ||
      app.microphoneSettings.microphoneGainPercent != percent ||
      app.microphoneControlsRuntime.status != 'active') {
    throw StateError('Requested processor and manual gain must be active');
  }
  final generation = await _bridge.invokeMethod<int>('qaBeginMicProbe', ids);
  if (generation == null) throw StateError('No native probe');
  final args = {'generation': generation};
  Future<void> switchGate(String command) async {
    if (await _bridge.invokeMethod<bool>(command, args) != true) {
      throw StateError('Native measurement gate did not acknowledge command');
    }
  }

  late final List<dynamic>? result;
  try {
    await Future<void>.delayed(const Duration(milliseconds: 300));
    if (app.room != room || !mapEquals(ids, _sources(room))) {
      throw StateError('Room or microphone changed before measurement');
    }
    await switchGate('qaOpenMicProbe');
    for (var i = 0; i < 20; i++) {
      await Future<void>.delayed(const Duration(milliseconds: 100));
      if (app.room != room || !mapEquals(ids, _sources(room))) {
        throw StateError('Room or microphone changed during measurement');
      }
    }
    await switchGate('qaCloseMicProbe');
    await Future<void>.delayed(const Duration(milliseconds: 300));
  } finally {
    result = await _bridge.invokeListMethod<dynamic>('qaFinishMicProbe', args);
  }
  final after = app.noiseSuppressionRuntime;
  if (after.effectiveMode != engine ||
      after.processedFrames <= before.processedFrames ||
      after.fallbackFrames != before.fallbackFrames ||
      app.microphoneControlsRuntime.status != 'active' ||
      result?.length != 3) {
    throw StateError('Incomplete processing or fallback during measurement');
  }
  final rows = result!.map((e) => Map<String, num>.from(e as Map)).toList();
  if (rows.any(
    (row) =>
        row['before']! < 5 ||
        row['after']! < 5 ||
        row['invalid'] != 0 ||
        row['excess'] != 0 ||
        row['blocks']! < 100 ||
        !row['rms']!.isFinite,
  )) {
    throw StateError('Insufficient valid 10 ms microphone callbacks');
  }
  return rows;
}
