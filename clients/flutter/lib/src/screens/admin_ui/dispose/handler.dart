import '../native_bindings.dart';
import '../lifecycle/context.dart';

mixin AdminScreenStateDisposeBinding on AdminScreenStateContext {
  @override
  void dispose() {
    widget.state.workspace.panelExit.unregister(this);
    executeAdminDispose();
    super.dispose();
  }
}

extension AdminScreenStateDisposeBindingAction on AdminScreenStateContext {
  void executeAdminDispose() {
    WidgetsBinding.instance.removeObserver(this);
    adminMediaRefreshTimer?.cancel();
    adminTopologyMutations
      ..removeListener(adminOnTopologyMutationChanged)
      ..dispose();
    adminTitleFocus.dispose();
    adminCategoryName.dispose();
    adminCategoryRename.dispose();
    adminChannelName.dispose();
    adminChannelRename.dispose();
    adminChannelDescription.dispose();
    adminAccountSearch.dispose();
    for (final node in adminAccountSwitchFocusNodes.values) {
      node.dispose();
    }
    adminAuditActor.dispose();
    for (final focusNode in adminAccountSaveFocusNodes.values) {
      focusNode.dispose();
    }
    for (final focusNode in adminAccountActionFocusNodes.values) {
      focusNode.dispose();
    }
  }
}
