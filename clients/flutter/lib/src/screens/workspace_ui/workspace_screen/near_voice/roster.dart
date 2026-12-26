import '../../native_bindings.dart';
import '../../voice_participant_room/component.dart';
import '../lifecycle/context.dart';
import 'pane.dart';

extension ConversationRoster on WorkspaceScreenStateContext {
  Widget conversationRoster() {
    final state = widget.state;
    return ListenableBuilder(
      listenable: Listenable.merge([state, ?state.room]),
      builder: (context, _) {
        final room = state.room;
        if (state.voicePhase != VoicePhase.connected &&
            state.voicePhase != VoicePhase.listener &&
            state.voicePhase != VoicePhase.reconnecting) {
          return Center(child: Text(state.voiceChannel?.name ?? ''));
        }
        final people =
            room?.remoteParticipants.values.toList() ??
            const <RemoteParticipant>[];
        return WorkspaceVoiceParticipantRoom(
          state: state,
          room: room,
          compact: true,
          participants: people,
          screens: people
              .where((p) => firstDiscoverableRemoteScreenPublication(p) != null)
              .toList(),
          onScreenSelected: (identity) {
            openVoiceView();
            workspaceSelectVoiceScreen(identity);
          },
        );
      },
    );
  }
}
