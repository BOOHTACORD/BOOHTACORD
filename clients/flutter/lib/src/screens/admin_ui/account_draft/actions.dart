import '../native_bindings.dart';
import '../lifecycle/context.dart';
import 'model.dart';

extension AdminDraftActions on AdminScreenStateContext {
  bool adminHasChanges(String id) {
    final baseline = adminAccountBaselines[id];
    final draft = adminAccountDrafts[id];
    return baseline != null &&
        draft != null &&
        adminDraftChanged(baseline, draft);
  }

  bool adminCanSave(AdminAccount account) {
    final id = account.accountId;
    return adminAccountsCurrent &&
        adminHasChanges(id) &&
        identical(adminAccountBaselines[id], account) &&
        !adminBusyAccountIds.contains(id) &&
        !adminAccountConflicts.containsKey(id);
  }

  void adminEditDraft(AdminAccount account, VoidCallback edit) {
    adminMutateView(() {
      adminSaveSuccesses.remove(account.accountId);
      adminSaveErrors.remove(account.accountId);
      edit();
    });
  }

  void adminAcceptAccount(AdminAccount account) {
    final id = account.accountId;
    adminAccountBaselines[id] = account;
    adminAccountDrafts[id] = AdminAccountDraft(
      role: account.role,
      blocked: account.blocked,
    );
    adminAccountConflicts.remove(id);
    adminSaveErrors.remove(id);
    adminSaveSuccesses.remove(id);
  }

  void adminCancelAccount(AdminAccount account) {
    final id = account.accountId;
    if (!adminAccountsCurrent || adminBusyAccountIds.contains(id)) return;
    final current = adminAccounts
        .where((item) => item.accountId == id)
        .firstOrNull;
    if (current == null || adminAccountConflicts.containsKey(id)) return;
    adminMutateView(() {
      adminAcceptAccount(current);
      adminAccountsError = null;
      adminAccountsStatus = null;
    });
    adminAccountSwitchFocusNodes[id]?.requestFocus();
  }
}
