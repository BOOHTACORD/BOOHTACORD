import '../near_voice/layout.dart';
import '../../native_bindings.dart';
import 'synchronize_screen_selection.dart';
import 'synchronize_pinned_publication.dart';
import 'restore_workspace_panel_focus.dart';

import '../lifecycle/context.dart';
import '../handler_bindings.dart';

mixin WorkspaceScreenStateWorkspaceWorkspaceChangedBinding
    on WorkspaceScreenStateContext {
  @override
  void workspaceWorkspaceChanged() {
    executeWorkspaceScreenStateWorkspaceWorkspaceChanged();
  }
}

extension WorkspaceScreenStateWorkspaceWorkspaceChangedAction
    on WorkspaceScreenStateContext {
  void executeWorkspaceScreenStateWorkspaceWorkspaceChanged() {
    final state = widget.state;
    if (workspaceFullVoice != null &&
        (!voiceWithChat ||
            workspaceFullVoice != state.voiceChannel?.id ||
            workspaceFullOrigin != state.workspace.selectionRevision ||
            state.workspacePanel != WorkspacePanel.none)) {
      workspaceFullVoice = null;
    }
    final inRoom =
        state.selectedChannel?.id == state.voiceChannel?.id &&
        state.selectedDirectMessage == null &&
        state.workspacePanel == WorkspacePanel.none;
    if (workspaceDesktop &&
        workspaceFullVoice == null &&
        !inRoom &&
        workspaceMiniScreenIdentity != null &&
        workspacePinnedScreenIdentity != workspaceMiniScreenIdentity) {
      workspaceStopWatchingPinnedScreen();
    }
    synchronizeScreenSelection();
    synchronizePinnedPublication();
    restoreWorkspacePanelFocus();
  }
}
