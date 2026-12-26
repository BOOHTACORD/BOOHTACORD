import '../../near_voice/full.dart';
import 'conversation.dart';
import '../../near_voice/layout.dart';
import '../../near_voice/pane.dart';
import '../../../members_panel/component.dart';
import '../../../sidebar/component.dart';
import '../../../workspace_search_panel/component.dart';
import '../../../native_bindings.dart';
import '../../lifecycle/context.dart';

extension WorkspaceScreenWorkspacePanelsRenderer
    on WorkspaceScreenStateContext {
  ExcludeFocus renderWorkspaceScreenWorkspacePanels(
    NearLayout near,
    bool modalOverlayActive,
    bool wide,
    bool medium,
    bool pinnedMiniVisible,
    bool showMemberToggle,
    bool showPermanentMembers,
    bool searchPanelActive,
    bool searchPanelModal,
    Widget Function() pinnedMiniLayer,
  ) => ExcludeFocus(
    excluding: modalOverlayActive,
    child: Row(
      children: [
        SizedBox(
          key: const ValueKey('workspace-sidebar'),
          width:
              (near.available
                  ? 248
                  : wide
                  ? GcLayout.navWide
                  : medium
                  ? GcLayout.navMedium
                  : GcLayout.navSmall) -
              1,
          child: WorkspaceSidebar(
            state: widget.state,
            showVoiceDock: !workspaceDesktop,
            conversationTrigger:
                workspaceDesktop && widget.state.voiceChannel != null
                ? Column(
                    mainAxisSize: MainAxisSize.min,
                    children: [
                      if (!near.full) ?roomPinControl,
                      if (!searchPanelModal || !near.available)
                        voiceTrigger(near),
                    ],
                  )
                : roomPinControl,
            onSearch: workspaceToggleSearch,
            searchFocusNode: workspaceSearchTriggerFocus,
          ),
        ),
        const VerticalDivider(width: 1),
        Expanded(
          child: Column(
            children: [
              Expanded(
                child: renderConversation(
                  near,
                  pinnedMiniVisible,
                  showMemberToggle,
                  pinnedMiniLayer,
                ),
              ),
              if (workspaceDesktop &&
                  widget.state.voiceChannel != null &&
                  (!near.available || near.full))
                conversationDock(),
            ],
          ),
        ),
        if (near.expanded) ...[
          const VerticalDivider(width: 1),
          SizedBox(width: near.width - 1, child: conversationPane()),
        ],
        if (showPermanentMembers) ...[
          const VerticalDivider(width: 1),
          SizedBox(
            width: (wide ? GcLayout.asideWide : GcLayout.asideMedium) - 1,
            child: WorkspaceMembersPanel(state: widget.state),
          ),
        ],
        if (searchPanelActive && !searchPanelModal) ...[
          const VerticalDivider(width: 1),
          SizedBox(width: 380, child: workspaceSearchView(widget.state)),
        ],
      ],
    ),
  );
}
