import '../../../participant_member/component.dart';
import '../../../participant_deafened/component.dart';
import '../../../voice_participant_account_id/component.dart';
import '../../../voice_participant_card/component.dart';
import '../../../native_bindings.dart';
import '../../lifecycle/context.dart';

extension VoiceRosterRows on WorkspaceVoiceParticipantRoomContext {
  Widget participantRow(int index) {
    if (index == 0) {
      final localIdentity = room?.localParticipant?.identity;
      final quality = state.screenShareSelectedQuality;
      return WorkspaceVoiceParticipantCard(
        key: const ValueKey('voice-participant-card:self'),
        state: state,
        name: state.profile?.displayName.trim().isNotEmpty == true
            ? state.profile!.displayName
            : 'Вы',
        avatarUrl: state.profile?.avatarUrl,
        avatarIdentity: state.user?.accountId ?? localIdentity ?? 'local',
        muted: state.microphoneMuted,
        microphoneUnavailable: state.microphoneUnavailable,
        deafened: state.deafened,
        speaking: room?.localParticipant?.isSpeaking ?? false,
        isLocal: true,
        watchingScreen: audience.any(
          (id) => id.toLowerCase() == state.user?.accountId.toLowerCase(),
        ),
        hasScreen: state.screenSharePhase == ScreenSharePhase.sharing,
        previewIdentity: localIdentity ?? 'local',
        previewThumbnail: localIdentity == null
            ? null
            : state.screenThumbnails[localIdentity],
        previewCaption: '${quality.resolution}p · ${quality.frameRate} FPS',
        onScreenTap:
            state.screenSharePhase == ScreenSharePhase.sharing &&
                onScreenSelected != null
            ? () {
                if (state.room == room &&
                    state.screenSharePhase == ScreenSharePhase.sharing) {
                  onScreenSelected!(null);
                }
              }
            : null,
      );
    }
    final participant = participants[index - 1];
    final volume = state.participantVolume(participant);
    final screen = firstDiscoverableRemoteScreenPublication(participant);
    final hasScreen = screen != null;
    bool current() =>
        state.room == room &&
        room?.remoteParticipants[participant.identity] == participant;
    final mic = participant.getTrackPublicationBySource(TrackSource.microphone);
    return WorkspaceVoiceParticipantCard(
      key: ValueKey('voice-participant-card:${participant.sid}'),
      state: state,
      name: participant.name.trim().isEmpty ? 'Участник' : participant.name,
      memberAccountId: workspaceVoiceParticipantAccountId(participant),
      avatarUrl: workspaceParticipantMember(state, participant)?.avatarUrl,
      avatarIdentity:
          workspaceVoiceParticipantAccountId(participant) ??
          participant.identity,
      muted: mic?.muted ?? false,
      microphoneUnavailable: mic == null,
      deafened: workspaceParticipantDeafened(participant),
      speaking: participant.isSpeaking,
      volume: volume,
      onVolumeChanged: volume == null
          ? null
          : (level) {
              if (current()) {
                unawaited(state.setParticipantVolume(participant, level));
              }
            },
      hasScreen: hasScreen,
      watchingScreen: audience.any(
        (id) =>
            id.toLowerCase() ==
            workspaceVoiceParticipantAccountId(participant)?.toLowerCase(),
      ),
      previewIdentity: participant.identity,
      previewThumbnail: state.screenThumbnails[participant.identity],
      previewCaption: _screenPreviewCaption(screen?.name ?? ''),
      onScreenTap: hasScreen && onScreenSelected != null
          ? () {
              if (current() &&
                  firstDiscoverableRemoteScreenPublication(participant)?.sid ==
                      screen.sid) {
                onScreenSelected!(participant.identity);
              }
            }
          : null,
    );
  }
}

String _screenPreviewCaption(String trackName) {
  final match = RegExp(r'screenshare-(\d+)p-(\d+)fps').firstMatch(trackName);
  if (match == null) return '';
  return '${match.group(1)}p · ${match.group(2)} FPS';
}
