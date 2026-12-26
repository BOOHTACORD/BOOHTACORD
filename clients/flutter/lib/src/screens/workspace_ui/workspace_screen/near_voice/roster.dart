import '../../native_bindings.dart';
import '../../participant_name/component.dart';
import '../lifecycle/context.dart';
import 'pane.dart';

extension ConversationRoster on WorkspaceScreenStateContext {
  Widget conversationRoster() {
    final state = widget.state;
    final room = state.room;
    return ListenableBuilder(
      listenable: room ?? state,
      builder: (context, _) {
        final people =
            room?.remoteParticipants.values.toList() ??
            const <RemoteParticipant>[];
        return ListView(
          padding: const EdgeInsets.all(12),
          children: [
            Text(
              state.voiceChannel?.name ?? '',
              style: Theme.of(context).textTheme.titleMedium,
            ),
            const SizedBox(height: 12),
            if (state.voicePhase == VoicePhase.connected ||
                state.voicePhase == VoicePhase.listener)
              const ListTile(
                contentPadding: EdgeInsets.zero,
                leading: Icon(Icons.person_outline),
                title: Text('Вы'),
              ),
            for (final person in people)
              ListTile(
                contentPadding: EdgeInsets.zero,
                leading: Icon(
                  person.isSpeaking ? Icons.graphic_eq : Icons.person_outline,
                ),
                title: Text(
                  workspaceParticipantName(person),
                  maxLines: 2,
                  overflow: TextOverflow.ellipsis,
                ),
                trailing:
                    person.videoTrackPublications.any(
                      isDiscoverableRemoteScreenPublication,
                    )
                    ? IconButton(
                        tooltip: 'Открыть демонстрацию',
                        icon: const Icon(Icons.screen_share_outlined),
                        onPressed: () {
                          if (state.room != room ||
                              room?.remoteParticipants[person.identity] !=
                                  person ||
                              !person.videoTrackPublications.any(
                                isDiscoverableRemoteScreenPublication,
                              )) {
                            return;
                          }
                          openVoiceView();
                          workspaceSelectVoiceScreen(person.identity);
                        },
                      )
                    : null,
              ),
          ],
        );
      },
    );
  }
}
