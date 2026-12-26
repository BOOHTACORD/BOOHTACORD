import '../../../participant_name/component.dart';
import '../../../voice_participant_account_id/component.dart';
import '../../../voice_viewer_participants_menu.dart';
import '../../../voice_participant_room/component.dart';
import '../../../native_bindings.dart';
import '../../../../../features/voice/viewer_pending/recovery.dart';
import '../../lifecycle/context.dart';

extension VoiceRoomEndedScreenRenderer on WorkspaceVoiceRoomStateContext {
  VoiceScreenEndedView renderVoiceRoomEndedScreen(
    RemoteTrackPublication<RemoteTrack>? selectedScreenPublication,
    VideoTrack? localScreenTrack,
    AppState state,
    Room? room,
    List<RemoteParticipant> screens,
    List<RemoteParticipant> participants,
  ) => VoiceScreenEndedView(
    connecting: selectedScreenPublication != null,
    recoveryExhausted: pendingScreenViewerRecoveryExhausted(
      state.voice,
      selectedScreenPublication,
    ),
    onRecoveryRetry: state.voice.retryRemoteScreenViewerRecovery,
    choices: [
      if (localScreenTrack != null)
        VoiceScreenChoice.local(
          selected: false,
          avatarIdentity: state.user?.accountId,
          avatarLabel: state.profile?.displayName ?? 'Вы',
          thumbnail: screenThumbnailForIdentity(
            state.screenThumbnails,
            room?.localParticipant?.identity,
          ),
        ),
      for (final participant in screens)
        VoiceScreenChoice(
          identity: participant.identity,
          label: workspaceParticipantName(participant),
          selected: false,
          accountId: workspaceVoiceParticipantAccountId(participant),
          avatarLabel: workspaceParticipantName(participant),
          thumbnail: screenThumbnailForIdentity(
            state.screenThumbnails,
            participant.identity,
          ),
          hasAudio: screenShareAudioPublication(participant) != null,
        ),
    ],
    participants: VoiceViewerParticipantsMenu(
      state: state,
      onScreenSelected: widget.onSelectScreen,
    ),
    participantsSidebar: WorkspaceVoiceParticipantRoom(
      state: state,
      room: room,
      participants: participants,
      screens: screens,
      compact: true,
      onScreenSelected: widget.onSelectScreen,
    ),
    onScreenSelected: widget.onSelectScreen,
    onReturnToParticipants: () => widget.onSelectScreen(''),
  );
}
