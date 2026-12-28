import '../native_bindings.dart';
import '../../workspace_ui/member_profile_popover/kick/feedback.dart';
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
        content: Text('Отключить ${account.displayName} от голосового канала?'),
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
      adminAccountsStatus = 'Отключаем участника «${account.displayName}»…';
      adminAccountsError = null;
    });
    try {
      final revoked = await widget.state.api.kickAdminVoiceParticipant(
        account.accountId,
      );
      if (ticket.isActive && adminAccountsCurrent) {
        adminMutateView(
          () => adminAccountsStatus = KickFeedback.result(revoked).message,
        );
      }
    } catch (cause) {
      if (ticket.isActive && adminAccountsCurrent) {
        adminMutateView(() {
          adminAccountsStatus = null;
          final feedback = KickFeedback.failure(cause);
          adminAccountsError = feedback.step == KickStep.check
              ? 'Не удалось подтвердить отключение. Проверьте состав голосового канала.'
              : feedback.message;
        });
      }
    } finally {
      if (mounted) {
        adminMutateView(() => adminBusyAccountIds.remove(account.accountId));
      }
    }
  }
}
