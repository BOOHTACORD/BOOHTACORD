import '../native_bindings.dart';
import 'lifecycle/widget.dart';
export 'lifecycle/widget.dart';

// Reparent one live panel when the tool moves between the aside and drawer.
// A new conversation or session gets fresh controllers and request guards.
Widget workspaceSearchView(AppState state) => KeyedSubtree(
  key: GlobalObjectKey(state.workspace),
  child: WorkspaceWorkspaceSearchPanel(
    key: ValueKey((
      state.workspace.searchSessionEpoch,
      state.user?.accountId,
      state.selectedChannel?.id,
      state.selectedDirectMessage?.id,
    )),
    state: state,
  ),
);
