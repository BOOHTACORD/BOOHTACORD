import '../native_bindings.dart';
import '../lifecycle/context.dart';

mixin AdminScreenStateAdminCreateResetLinkBinding on AdminScreenStateContext {
  @override
  Future<void> adminCreateResetLink(AdminAccount account) =>
      executeAdminCreateResetLink(account);
}

extension AdminScreenStateAdminCreateResetLinkBindingAction
    on AdminScreenStateContext {
  Future<void> executeAdminCreateResetLink(AdminAccount account) async {
    if (!adminAccountsCurrent ||
        adminBusyAccountIds.contains(account.accountId)) {
      return;
    }
    final ticket = widget.state.workspace.scope.capture();
    adminMutateView(() {
      adminResetLink = null;
      adminResetLogin = null;
      adminBusyAccountIds.add(account.accountId);
      adminAccountsError = null;
    });
    try {
      final result = await widget.state.api.createAdminPasswordResetLink(
        account.accountId,
      );
      if (ticket.isActive && adminAccountsCurrent) {
        adminMutateView(() {
          adminResetLink = result;
          adminResetLogin = account.login;
        });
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
