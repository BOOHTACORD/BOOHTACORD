import '../../../../../features/workspace/search/session.dart';
import '../../../native_bindings.dart';
import '../../lifecycle/context.dart';

extension WorkspaceSearchPanelHeaderControlsRenderer
    on WorkspaceWorkspaceSearchPanelStateContext {
  SizedBox renderWorkspaceSearchPanelHeaderControls(
    bool compact,
    double horizontalPadding,
  ) => SizedBox(
    key: const ValueKey('workspace-search-header'),
    height: compact ? 68 : 72,
    child: Padding(
      padding: EdgeInsets.fromLTRB(
        horizontalPadding,
        compact ? 0 : 4,
        compact ? 12 : horizontalPadding,
        0,
      ),
      child: Row(
        children: [
          Expanded(
            child: Text(
              mode == SearchMode.pins
                  ? 'Закреплённые'
                  : mode == SearchMode.navigation
                  ? 'Каналы и люди'
                  : 'Поиск сообщений',
              maxLines: 1,
              overflow: TextOverflow.ellipsis,
              style: const TextStyle(
                color: GcColors.text,
                fontSize: 16,
                fontWeight: FontWeight.w600,
              ),
            ),
          ),
          if (pinsChannel != null)
            IconButton(
              tooltip: 'Закреплённые',
              onPressed: () => selectSearchMode(
                mode == SearchMode.pins ? SearchMode.messages : SearchMode.pins,
              ),
              icon: const Icon(Icons.push_pin_outlined, size: 20),
            ),
          IconButton(
            tooltip: mode == SearchMode.navigation
                ? 'Поиск сообщений'
                : 'Каналы и люди',
            onPressed: () => selectSearchMode(
              mode == SearchMode.navigation
                  ? SearchMode.messages
                  : SearchMode.navigation,
            ),
            icon: Icon(
              mode == SearchMode.navigation
                  ? Icons.chat_bubble_outline
                  : Icons.people_outline,
              size: 20,
            ),
          ),
          IconButton(
            tooltip: 'Закрыть поиск',
            constraints: BoxConstraints.tightFor(
              width: compact ? 44 : 36,
              height: compact ? 44 : 36,
            ),
            padding: EdgeInsets.zero,
            onPressed: state.closeSearchPanel,
            icon: const Icon(Icons.close, size: 20),
          ),
        ],
      ),
    ),
  );
}
