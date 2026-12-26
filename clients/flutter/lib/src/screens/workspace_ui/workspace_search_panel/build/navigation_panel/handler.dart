import '../../../native_bindings.dart';
import '../../lifecycle/context.dart';
import '../../../../guild_quick_jump/component.dart';
import '../../../../guild_quick_jump/factory.dart';

extension QuickJumpNavigationRenderer
    on WorkspaceWorkspaceSearchPanelStateContext {
  Widget renderQuickJumpNavigation() => GuildQuickJumpPanel(
    createOwner: () => guildQuickJumpOwner(state),
    initialQuery: navigationQuery,
    onChanged: (value) {
      navigationQuery = value;
      workspaceSaveSearchSession();
    },
  );
}
