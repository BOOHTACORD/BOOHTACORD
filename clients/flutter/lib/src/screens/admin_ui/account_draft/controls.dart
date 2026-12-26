import '../native_bindings.dart';
import '../lifecycle/context.dart';
import 'actions.dart';

extension AdminDraftControls on AdminScreenStateContext {
  Widget adminSaveFeedback(AdminAccount account) {
    final error = adminSaveErrors[account.accountId];
    final message = error ?? adminSaveSuccesses[account.accountId];
    if (message == null) return const SizedBox.shrink();
    return Semantics(
      liveRegion: true,
      child: Text(
        message,
        style: TextStyle(
          color: error == null ? GcColors.success : GcColors.dangerText,
        ),
      ),
    );
  }

  Widget adminApplyAccountButton(AdminAccount account) {
    final id = account.accountId;
    return ActionButton(
      label: 'Применить',
      buttonKey: ValueKey('save-account:$id'),
      focusNode: adminAccountSaveFocusNodes.putIfAbsent(id, FocusNode.new),
      loading: adminSavingAccountIds.contains(id),
      loadingLabel: 'Сохраняем изменения участника',
      onPressed: adminCanSave(account) ? () => adminSaveAccount(account) : null,
    );
  }

  Widget adminResetPasswordButton(AdminAccount account) => ActionButton(
    label: 'Сбросить пароль',
    variant: ActionButtonVariant.secondary,
    buttonKey: ValueKey('reset-account:${account.accountId}'),
    onPressed: adminBusyAccountIds.contains(account.accountId)
        ? null
        : () => adminCreateResetLink(account),
  );

  Widget adminAccountChanges(AdminAccount account) {
    final id = account.accountId;
    final draft = adminAccountDrafts[id];
    if (draft == null || !adminHasChanges(id)) return const SizedBox.shrink();
    final baseline = adminAccountBaselines[id]!;
    return Padding(
      padding: const EdgeInsets.symmetric(vertical: 4),
      child: Wrap(
        runSpacing: 4,
        spacing: 12,
        crossAxisAlignment: WrapCrossAlignment.center,
        children: [
          Semantics(
            liveRegion: true,
            child: Text(
              [
                'Не сохранено.',
                if (draft.blocked != baseline.blocked)
                  draft.blocked
                      ? 'Будет заблокирован после сохранения.'
                      : 'Доступ будет восстановлен после сохранения.',
                if (draft.role != baseline.role)
                  draft.role == 'ADMINISTRATOR'
                      ? 'Новая роль — администратор.'
                      : 'Новая роль — участник.',
              ].join(' '),
            ),
          ),
          if (!adminAccountConflicts.containsKey(id))
            ActionButton(
              label: 'Отменить',
              buttonKey: ValueKey('cancel-account:$id'),
              variant: ActionButtonVariant.secondary,
              onPressed: adminBusyAccountIds.contains(id)
                  ? null
                  : () => adminCancelAccount(account),
            ),
        ],
      ),
    );
  }
}
