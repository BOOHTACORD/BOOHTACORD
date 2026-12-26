import '../account_draft/leave.dart';
import '../native_bindings.dart';
import '../lifecycle/context.dart';

mixin AdminScreenStateInitStateBinding on AdminScreenStateContext {
  @override
  void initState() {
    super.initState();
    adminRegisterLeave();
    executeAdminInitState();
  }
}

extension AdminScreenStateInitStateBindingAction on AdminScreenStateContext {
  void executeAdminInitState() {
    adminSelectedAdminSection = widget.state.workspace.adminSection;
    final initial = widget.state.topology?.categories.firstOrNull;
    adminCategoryId = initial?.id;
    adminCreateCategoryId = initial?.id;
    adminCategoryRename.text = initial?.name ?? '';
    adminTopologyMutations = AdminTopologyMutationController(
      api: widget.state.api,
      topologyProvider: () => widget.state.topology,
      refreshTopology: widget.state.refreshTopology,
      confirm: (confirmation) async {
        final target = (adminCategoryId, adminChannelId, adminOpenTask);
        final ticket = widget.state.workspace.scope.capture();
        final accountId = widget.state.session.user?.accountId;
        final approved = await showConfirmationDialog<bool>(
          context: context,
          cancelOn: widget.state,
          shouldCancel: () =>
              widget.state.session.user?.accountId != accountId ||
              !(confirmation.stillCurrent?.call() ?? true),
          builder: (dialogContext) => AlertDialog(
            title: Text(confirmation.title),
            content: Text(confirmation.content),
            actions: [
              ActionButton(
                autofocus: true,
                variant: ActionButtonVariant.secondary,
                onPressed: () => Navigator.pop(dialogContext, false),
                label: 'Отмена',
              ),
              ActionButton(
                variant: ActionButtonVariant.destructive,
                onPressed: () => Navigator.pop(dialogContext, true),
                label: confirmation.confirmLabel,
              ),
            ],
          ),
        );
        return mounted &&
            ticket.isActive &&
            adminAccountsCurrent &&
            adminSelectedAdminSection == AdminSection.channels &&
            target == (adminCategoryId, adminChannelId, adminOpenTask) &&
            (confirmation.stillCurrent?.call() ?? true) &&
            approved == true;
      },
    )..addListener(adminOnTopologyMutationChanged);
    WidgetsBinding.instance.addObserver(this);
    WidgetsBinding.instance.addPostFrameCallback((_) {
      if (mounted) {
        adminTitleFocus.requestFocus();
        adminLoadAccounts();
        if (adminSelectedAdminSection != AdminSection.members) {
          adminSelectSection(adminSelectedAdminSection);
        }
      }
    });
  }
}
