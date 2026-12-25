import '../native_bindings.dart';
import '../lifecycle/context.dart';
import '../account_draft/model.dart';
import '../account_draft/actions.dart';

mixin AdminScreenStateAdminLoadAccountsBinding on AdminScreenStateContext {
  @override
  Future<void> adminLoadAccounts({String? cursor, String? acceptedId}) async {
    final ticket = widget.state.workspace.scope.capture();
    while (adminAccountRefresh != null) {
      final pending = adminAccountRefresh!;
      if (cursor != null) return;
      await pending.future;
      if (!adminAccountsCurrent || !ticket.isActive) return;
    }
    if (!adminAccountsCurrent || !ticket.isActive) return;
    final refresh = Completer<void>();
    adminMutateView(() {
      adminAccountRefresh = refresh;
      adminAccountsError = null;
    });
    try {
      final rows = <AdminAccount>[];
      final visited = <String?>{};
      var next = cursor;
      do {
        if (!visited.add(next)) throw StateError('Повтор страницы участников.');
        final page = await widget.state.api.listAdminAccounts(cursor: next);
        if (!adminAccountsCurrent || !ticket.isActive) return;
        rows.addAll(page.accounts);
        next = page.nextCursor;
        if (page.accounts.isEmpty) break;
      } while (cursor == null &&
          next != null &&
          rows.length < adminAccounts.length);
      adminMutateView(() {
        adminAccounts = cursor == null ? rows : [...adminAccounts, ...rows];
        adminAccountCursor = next;
        for (final account in rows) {
          _mergeAccount(account, acceptedId);
        }
      });
    } catch (cause) {
      if (adminAccountsCurrent && ticket.isActive) {
        adminMutateView(() => adminAccountsError = cause.toString());
      }
    } finally {
      if (mounted) adminMutateView(() => adminAccountRefresh = null);
      refresh.complete();
    }
  }

  void _mergeAccount(AdminAccount account, String? acceptedId) {
    final id = account.accountId;
    final baseline = adminAccountBaselines[id];
    final draft = adminAccountDrafts[id];
    final conflict = adminAccountConflicts[id];
    if (baseline == null ||
        draft == null ||
        (id == acceptedId && !adminDraftChanged(account, draft)) ||
        (conflict == null && !adminDraftChanged(baseline, draft))) {
      adminAcceptAccount(account);
    } else if (conflict != null ||
        baseline.updatedAt != account.updatedAt ||
        id == acceptedId) {
      final review = adminAccountConflicts.putIfAbsent(
        id,
        () => AdminAccountConflict(before: baseline),
      );
      review.current = account;
    } else {
      adminAccountBaselines[id] = account;
    }
  }
}
