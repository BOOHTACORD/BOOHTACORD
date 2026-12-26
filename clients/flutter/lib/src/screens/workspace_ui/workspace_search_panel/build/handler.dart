import '../../workspace_screen/near_voice/layout.dart';
import '../../../../features/workspace/search/session.dart';
import 'header_controls/tabs.dart';
import 'messages.dart';
import 'header_controls/handler.dart';
import '../../native_bindings.dart';

import '../lifecycle/context.dart';
import '../handler_bindings.dart';
import 'navigation_panel/handler.dart';
import 'pins_panel/handler.dart';

mixin WorkspaceWorkspaceSearchPanelStateBuildBinding
    on WorkspaceWorkspaceSearchPanelStateContext {
  @override
  Widget build(BuildContext context) {
    return executeWorkspaceWorkspaceSearchPanelStateBuild(context);
  }
}

extension WorkspaceWorkspaceSearchPanelStateBuildAction
    on WorkspaceWorkspaceSearchPanelStateContext {
  Widget executeWorkspaceWorkspaceSearchPanelStateBuild(BuildContext context) {
    final current = workspaceCurrentConversation();
    if (workspaceScope == 'current' && current == null) workspaceScope = 'all';
    final compact = MediaQuery.sizeOf(context).width <= 720;

    final channel = pinsChannel;
    if (channel == null && mode == SearchMode.pins) {
      mode = SearchMode.messages;
    }
    final desktop = desktopShell(context);
    visited.add(mode);
    return Material(
      key: const ValueKey('workspace-search-panel'),
      color: GcColors.sidebar,
      child: Column(
        children: [
          if (desktop)
            SearchTabs(
              mode: mode,
              pins: channel != null,
              select: selectSearchMode,
              close: state.closeSearchPanel,
            )
          else
            renderWorkspaceSearchPanelHeaderControls(
              compact,
              compact ? 16 : 20,
            ),
          Expanded(
            child: IndexedStack(
              index: mode.index,
              sizing: StackFit.expand,
              children: [
                for (final tab in SearchMode.values)
                  ExcludeFocus(
                    excluding: tab != mode,
                    child: !visited.contains(tab)
                        ? const SizedBox.shrink()
                        : switch (tab) {
                            SearchMode.messages => messageBody(
                              current,
                              compact,
                            ),
                            SearchMode.navigation =>
                              renderQuickJumpNavigation(),
                            SearchMode.pins =>
                              channel == null
                                  ? const SizedBox.shrink()
                                  : renderTextPinsPanel(channel),
                          },
                  ),
              ],
            ),
          ),
        ],
      ),
    );
  }
}
