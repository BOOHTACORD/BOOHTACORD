import '../native_bindings.dart';
import '../lifecycle/context.dart';
import '../account_draft/model.dart';
import '../account_draft/actions.dart';

mixin AdminScreenStateAdminSaveAccountBinding on AdminScreenStateContext {
  @override
  Future<void> adminSaveAccount(AdminAccount account) async {
    if (!adminCanSave(account)) return;
    final id = account.accountId;
    final draft = adminAccountDrafts[id]!;
    if (account.updatedAt == null) {
      adminMutateView(
        () => adminSaveErrors[id] =
            'Обновите список участников: серверная версия аккаунта недоступна.',
      );
      return;
    }
    final ticket = widget.state.workspace.scope.capture();
    bool current() => ticket.isActive && adminAccountsCurrent;
    adminMutateView(() {
      adminBusyAccountIds.add(id);
      adminSavingAccountIds.add(id);
      adminAccountsStatus = null;
      adminSaveErrors.remove(id);
      adminSaveSuccesses.remove(id);
    });
    try {
      await widget.state.api.updateAdminAccount(
        accountId: id,
        role: draft.role,
        blocked: draft.blocked,
        expectedUpdatedAt: account.updatedAt,
      );
      if (!current()) return;
      await adminLoadAccounts(acceptedId: id);
      if (!current()) return;
      adminMutateView(() {
        if (adminAccountConflicts.containsKey(id) || adminHasChanges(id)) {
          adminAccountConflicts.putIfAbsent(
            id,
            () => AdminAccountConflict(before: account),
          );
          adminSaveErrors[id] = 'Не удалось подтвердить изменения. Обновите список и сравните данные.';
        } else {
          adminSaveSuccesses[id] = 'Изменения для @${account.login} сохранены.';
        }
      });
    } catch (cause) {
      if (!current()) return;
      if (cause is ApiFailure && cause.status == 409) {
        adminAccountConflicts[id] = AdminAccountConflict(before: account);
        await adminLoadAccounts();
        if (current()) {
          adminMutateView(
            () => adminSaveErrors[id] = 'Участник изменён другим администратором. Черновик сохранён. Сравните данные и повторите действие.',
          );
        }
      } else {
        adminMutateView(() => adminSaveErrors[id] = cause.toString());
      }
    } finally {
      if (mounted) {
        adminMutateView(() {
          adminBusyAccountIds.remove(id);
          adminSavingAccountIds.remove(id);
        });
        WidgetsBinding.instance.addPostFrameCallback((_) {
          if (!current()) return;
          final focusNode =
              adminHasChanges(id) && !adminAccountConflicts.containsKey(id)
              ? adminAccountSaveFocusNodes[id]
              : adminAccountSwitchFocusNodes[id];
          if (focusNode?.context != null) focusNode!.requestFocus();
        });
      }
    }
  }
}
