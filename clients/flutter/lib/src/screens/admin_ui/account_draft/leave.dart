import '../native_bindings.dart';
import '../lifecycle/context.dart';
import 'actions.dart';

extension AdminDraftLeave on AdminScreenStateContext {
  void adminRegisterLeave() {
    adminOwnerId = widget.state.user?.accountId;
    widget.state.workspace.panelExit.register(this, _requestDiscard);
  }

  FutureOr<bool> _requestDiscard() {
    if (!adminAccountsCurrent) return true;
    if (adminSavingAccountIds.isNotEmpty) return false;
    if (adminAccountConflicts.isEmpty &&
        !adminAccountDrafts.keys.any(adminHasChanges)) {
      return true;
    }
    return _confirmDiscard();
  }

  Future<bool> _confirmDiscard() async {
    final ticket = widget.state.workspace.scope.capture();
    final confirmed = await showConfirmationDialog<bool>(
      context: context,
      cancelOn: widget.state,
      shouldCancel: () => !ticket.isActive || !adminAccountsCurrent,
      builder: (dialog) => AlertDialog(
        title: const Text('Отбросить изменения участников?'),
        content: const Text('Изменения ролей и доступа ещё не сохранены.'),
        actions: [
          ActionButton(
            variant: ActionButtonVariant.secondary,
            autofocus: true,
            onPressed: () => Navigator.pop(dialog, false),
            label: 'Отмена',
          ),
          ActionButton(
            variant: ActionButtonVariant.destructive,
            onPressed: () => Navigator.pop(dialog, true),
            label: 'Выйти без сохранения',
          ),
        ],
      ),
    );
    return confirmed == true &&
        ticket.isActive &&
        adminAccountsCurrent &&
        adminSavingAccountIds.isEmpty;
  }
}
