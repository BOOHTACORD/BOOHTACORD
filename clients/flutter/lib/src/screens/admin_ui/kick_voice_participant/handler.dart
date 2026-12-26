import '../native_bindings.dart';
import '../lifecycle/context.dart';

mixin AdminScreenStateAdminKickVoiceParticipantBinding
    on AdminScreenStateContext {
  @override
  Future<void> adminKickVoiceParticipant(AdminAccount account) =>
      executeAdminKickVoiceParticipant(account);
}

extension AdminScreenStateAdminKickVoiceParticipantBindingAction
    on AdminScreenStateContext {
  Future<void> executeAdminKickVoiceParticipant(AdminAccount account) async {
    if (!adminAccountsCurrent ||
        adminBusyAccountIds.contains(account.accountId)) {
      return;
    }
    final ticket = widget.state.workspace.scope.capture();
    final confirmed = await showConfirmationDialog<bool>(
      context: context,
      cancelOn: widget.state,
      shouldCancel: () => !ticket.isActive || !adminAccountsCurrent,
      builder: (context) => AlertDialog(
        title: const Text('Отключить от голоса?'),
        content: const Text('Отключить участника от голосового канала?'),
        actions: [
          ActionButton(
            variant: ActionButtonVariant.secondary,
            onPressed: () => Navigator.pop(context, false),
            label: 'Отмена',
          ),
          ActionButton(
            variant: ActionButtonVariant.destructive,
            onPressed: () => Navigator.pop(context, true),
            label: 'Отключить',
          ),
        ],
      ),
    );
    if (confirmed != true || !ticket.isActive || !adminAccountsCurrent) return;
    adminMutateView(() {
      adminBusyAccountIds.add(account.accountId);
      adminAccountsStatus = null;
      adminAccountsError = null;
    });
    try {
      final revoked = await widget.state.api.kickAdminVoiceParticipant(
        account.accountId,
      );
      if (ticket.isActive && adminAccountsCurrent) {
        adminMutateView(
          () => adminAccountsStatus = revoked > 0
              ? 'Подключение отозвано.'
              : 'Активное голосовое подключение не найдено.',
        );
      }
    } catch (cause) {
      if (ticket.isActive && adminAccountsCurrent) {
        adminMutateView(() => adminAccountsError = cause.toString());
      }
    } finally {
      if (mounted) {
        adminMutateView(() => adminBusyAccountIds.remove(account.accountId));
      }
    }
  }
}
