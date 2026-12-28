import 'dart:async';

import 'package:livekit_client/livekit_client.dart';

import '../../features/voice/lifecycle/controller.dart';
import '../composition/owners.dart';

mixin AppVoiceVolumesAccess on AppOwners {
  String? get voiceVolumeWarning => voice.voiceVolumeWarning;
  Future<void> resetAudioVolumes() => voice.resetAudioVolumes();
  Future<void> flushVoiceVolumes() => voice.flushVoiceVolumes();
  RemoteParticipant? voiceParticipantForAccount(String id) =>
      voice.voiceParticipantForAccount(id);

  int? participantVolume(RemoteParticipant participant) =>
      voice.participantVolume(participant);

  int participantRestoreLevel(String accountId) =>
      voice.voiceVolumePreferences?.lastNonZero(accountId) ?? 100;

  int? screenShareVolume(RemoteParticipant participant) =>
      voice.screenShareVolume(participant);

  bool screenShareAudioMuted(RemoteParticipant participant) =>
      voice.screenShareAudioMuted(participant);

  Future<void> toggleScreenShareAudio(RemoteParticipant participant) =>
      voice.toggleScreenShareAudio(participant);

  Future<void> setScreenShareAudioMuted(
    RemoteParticipant participant,
    bool muted,
  ) => voice.setScreenShareAudioMuted(participant, muted);

  void Function(int) bindParticipantVolume(
    RemoteParticipant participant,
    String accountId,
  ) {
    final session = voice.scope.capture();
    final room = voice.room;
    final owner = voice.voiceVolumePreferences;
    final listener = voice.readUser()?.accountId;
    final server = voice.api.baseUrl;
    return (level) {
      if (!session.isActive ||
          room == null ||
          voice.readUser()?.accountId != listener ||
          voice.api.baseUrl != server ||
          !identical(room, voice.room) ||
          !identical(owner, voice.voiceVolumePreferences) ||
          !identical(
            room.remoteParticipants[participant.identity],
            participant,
          ) ||
          voice.voiceAccountId(participant) != accountId) {
        return;
      }
      unawaited(setParticipantVolume(participant, level));
    };
  }

  Future<void> setParticipantVolume(
    RemoteParticipant participant,
    num percent,
  ) => voice.setParticipantVolume(participant, percent);

  Future<void> setScreenShareVolume(
    RemoteParticipant participant,
    num percent,
  ) => voice.setScreenShareVolume(participant, percent);
}
