import 'dart:async';

import '../composition/owners.dart';
import '../../models.dart';

extension PanelNavigation on AppOwners {
  bool channelAvailable(GuildChannel channel) =>
      workspace.topology?.categories
          .expand((category) => category.channels)
          .any(
            (item) =>
                item.id == channel.id &&
                item.kind == channel.kind &&
                item.admissionClosed == channel.admissionClosed,
          ) ??
      true;

  Future<void> requestPanelExit(
    FutureOr<void> Function() action, {
    Future<bool> Function()? confirm,
    bool Function()? targetAvailable,
  }) {
    final ticket = session.scope.capture();
    final account = session.user?.accountId;
    final panel = workspace.workspacePanel;
    final selection = workspace.selectionRevision;
    return workspace.panelExit.run(
      action,
      current: () =>
          !disposed &&
          ticket.isActive &&
          !session.logoutBusy &&
          session.user?.accountId == account &&
          workspace.workspacePanel == panel &&
          workspace.selectionRevision == selection &&
          (targetAvailable?.call() ?? true),
      confirm: confirm,
    );
  }
}
