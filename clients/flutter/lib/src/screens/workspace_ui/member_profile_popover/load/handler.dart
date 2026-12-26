import '../../native_bindings.dart';
import '../lifecycle/context.dart';

mixin WorkspaceMemberProfilePopoverStateWorkspaceLoadBinding
    on WorkspaceMemberProfilePopoverStateContext {
  @override
  Future<void> workspaceLoad() async {
    if (workspaceLoading) return;
    final attempt = ++loadGeneration;
    final state = widget.state;
    final ticket = state.session.scope.capture();
    final account = state.user?.accountId;
    if (!ticket.isActive || account == null) return;
    final target = widget.memberId;
    bool current() =>
        mounted &&
        ticket.isActive &&
        loadGeneration == attempt &&
        account == state.user?.accountId &&
        target == widget.memberId;
    workspaceMutateView(() {
      workspaceLoading = true;
      workspaceError = null;
    });
    try {
      final member = await state.api.memberProfile(target);
      if (!current()) return;
      if (member.id != target) throw const ApiFailure('Участник недоступен.');
      workspaceMember = member;
    } catch (cause) {
      if (current()) {
        workspaceError = cause is ApiFailure
            ? cause.message
            : 'Не удалось загрузить профиль.';
      }
    } finally {
      if (current()) workspaceMutateView(() => workspaceLoading = false);
    }
  }
}
