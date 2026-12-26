import '../../native_bindings.dart';

abstract class WorkspaceVoiceParticipantRoomContext extends StatelessWidget {
  const WorkspaceVoiceParticipantRoomContext({
    super.key,
    required this.state,
    required this.room,
    required this.participants,
    required this.screens,
    required this.onScreenSelected,
    this.compact = false,
    this.showingLocalScreen,
  });
  final AppState state;
  final Room? room;
  final List<RemoteParticipant> participants;
  final List<RemoteParticipant> screens;
  final ValueChanged<String?>? onScreenSelected;
  final bool compact;
  final bool? showingLocalScreen;
  List<String> get audience => showingLocalScreen == true
      ? state.voice.ownerScreenViewerAccountIds
      : state.voice.screenViewerAccountIds;
}
