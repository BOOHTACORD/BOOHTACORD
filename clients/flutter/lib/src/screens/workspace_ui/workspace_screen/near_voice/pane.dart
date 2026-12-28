import '../../native_bindings.dart';
import '../../participant_actions/commands.dart';
import '../../voice_dock/component.dart';
import 'roster.dart';
import '../lifecycle/context.dart';
import 'layout.dart';
import 'status.dart';

extension NearVoicePanel on WorkspaceScreenStateContext {
  Widget voiceTrigger(NearLayout layout) => voiceStatus(
    layout,
    () => layout.canExpand ? setNearWanted(true) : openVoiceView(),
  );

  Widget conversationDock() => Focus(
    focusNode: workspaceCommandGroup,
    canRequestFocus: false,
    child: WorkspaceVoiceDock(state: widget.state),
  );

  Widget withScreenActions(Widget content) => ParticipantScreenAccess(
    select: (identity) {
      openVoiceView();
      workspaceSelectVoiceScreen(identity);
    },
    child: content,
  );

  void openVoiceView() {
    if (widget.state.workspacePanel == WorkspacePanel.search) {
      widget.state.closeSearchPanel();
    }
    workspaceFullOrigin = widget.state.workspace.selectionRevision;
    workspaceMutateView(
      () => workspaceFullVoice = widget.state.voiceChannel?.id,
    );
  }

  Widget conversationPane() {
    return Focus(
      focusNode: workspaceNearFocus,
      canRequestFocus: false,
      child: ColoredBox(
        key: const ValueKey('near-voice-pane'),
        color: GcColors.sidebar,
        child: Column(
          children: [
            Padding(
              padding: const EdgeInsets.only(left: 14, top: 6, bottom: 6),
              child: Row(
                children: [
                  const Expanded(
                    child: Text(
                      'Разговор рядом',
                      style: TextStyle(
                        fontSize: 14,
                        fontWeight: FontWeight.w600,
                      ),
                    ),
                  ),
                  IconButton(
                    focusNode: workspaceNearExpand,
                    tooltip: 'Развернуть разговор',
                    onPressed: openVoiceView,
                    icon: const Icon(Icons.open_in_full),
                  ),
                  IconButton(
                    tooltip: 'Свернуть разговор',
                    onPressed: () => setNearWanted(false),
                    icon: const Icon(Icons.chevron_right),
                  ),
                ],
              ),
            ),
            const Divider(height: 1),
            Expanded(child: conversationRoster()),
            conversationDock(),
          ],
        ),
      ),
    );
  }
}
