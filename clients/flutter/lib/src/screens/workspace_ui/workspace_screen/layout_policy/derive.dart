import '../near_voice/layout.dart';
import '../../native_bindings.dart';
import '../lifecycle/context.dart';

extension WorkspaceLayoutPolicy on WorkspaceScreenStateContext {
  ({
    NearLayout near,
    bool compact,
    bool medium,
    bool wide,
    bool searchPanelActive,
    bool searchPanelModal,
    bool fullScreenSearch,
    bool modalOverlayActive,
    bool showPermanentMembers,
    bool showMemberToggle,
  })
  workspaceLayout(BoxConstraints constraints) {
    final width = constraints.maxWidth;
    // The Windows minimum is the outer window. Its frame reduces the usable
    // width, so keep desktop navigation while a sidebar and chat still fit.
    final minimum = Theme.of(context).platform == TargetPlatform.windows
        ? GcLayout.navSmall + 480
        : 800.0;
    final desktop = desktopShell(context) && width >= minimum;
    final near = nearLayout(constraints, desktop);
    final compact = !desktop && width < GcLayout.mobileBreakpoint;
    if ((!near.expanded && workspaceNearFocus.hasFocus && !near.full) ||
        (near.expanded && workspaceNearTrigger.hasFocus)) {
      focusVoiceEntry();
    }
    final medium = width >= GcLayout.mediumBreakpoint;
    final wide = width >= GcLayout.wideBreakpoint;
    final voiceStageWide =
        wide && widget.state.selectedChannel?.kind == ChannelKind.voice;
    final searchPanelActive =
        widget.state.workspacePanel == WorkspacePanel.search;
    final searchPanelModal = searchPanelActive && (!medium || voiceStageWide);
    final fullScreenSearch = searchPanelActive && width <= 720;
    final modalOverlayActive = workspaceShowMembersDrawer || searchPanelModal;
    final showPermanentMembers =
        medium &&
        !near.available &&
        widget.state.workspacePanel == WorkspacePanel.none &&
        widget.state.selectedDirectMessage == null &&
        !voiceStageWide;
    final showMemberToggle =
        !showPermanentMembers &&
        widget.state.workspacePanel == WorkspacePanel.none &&
        widget.state.selectedDirectMessage == null;
    return (
      near: near,
      compact: compact,
      medium: medium,
      wide: wide,
      searchPanelActive: searchPanelActive,
      searchPanelModal: searchPanelModal,
      fullScreenSearch: fullScreenSearch,
      modalOverlayActive: modalOverlayActive,
      showPermanentMembers: showPermanentMembers,
      showMemberToggle: showMemberToggle,
    );
  }
}
