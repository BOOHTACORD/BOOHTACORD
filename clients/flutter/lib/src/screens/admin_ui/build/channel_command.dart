import '../lifecycle/context.dart';
import '../native_bindings.dart';

extension AdminChannelCommand on AdminScreenStateContext {
  // Capture what was shown, before a later rebuild or an async confirmation.
  VoidCallback? channelCommand(Future<void> Function() submit) {
    if (adminBusy) return null;
    final topology = widget.state.topology;
    final task = adminOpenTask;
    final ticket = widget.state.workspace.scope.capture();
    final selected = _selection;
    return () async {
      if (!mounted ||
          !ticket.isActive ||
          !adminAccountsCurrent ||
          adminBusy ||
          adminSelectedAdminSection != AdminSection.channels ||
          task == null ||
          task != adminOpenTask ||
          selected != _selection) {
        return;
      }
      if (topology != widget.state.topology) {
        adminFeedbackTask = task;
        adminTopologyMutations.reportError(
          'Структура изменилась. Проверьте выбор и повторите действие.',
        );
        return;
      }
      adminMutateView(() {
        adminSubmittingTask = true;
        adminFeedbackTask = task;
        adminTopologyMutations.status = null;
        adminTopologyMutations.error = null;
      });
      try {
        await submit();
      } finally {
        if (mounted) adminMutateView(() => adminSubmittingTask = false);
      }
    };
  }

  (String?, String?, String?, String?, ChannelKind) get _selection => (
    adminCategoryId,
    adminChannelId,
    adminMoveTargetCategoryId,
    adminCreateCategoryId,
    adminChannelKind,
  );

  void selectTopologyTarget(ChannelCategory? category, GuildChannel? channel) {
    if (adminBusy) return;
    adminMutateView(() {
      adminFeedbackTask = null;
      adminCategoryId = category?.id;
      adminChannelId = channel?.id;
      adminMoveTargetCategoryId = null;
      adminCategoryRename.text = category?.name ?? '';
      adminChannelRename.text = channel?.name ?? '';
      adminChannelDescription.text = channel?.description ?? '';
    });
  }
}
