import '../account_draft/leave.dart';
import '../native_bindings.dart';
import '../lifecycle/context.dart';
import '../lifecycle/widget.dart';

mixin AdminScreenStateDidUpdateWidgetBinding on AdminScreenStateContext {
  @override
  void didUpdateWidget(covariant AdminScreen oldWidget) {
    super.didUpdateWidget(oldWidget);
    if (oldWidget.state != widget.state) {
      oldWidget.state.workspace.panelExit.unregister(this);
      adminRegisterLeave();
    }
    final section = widget.state.workspace.adminSection;
    if (section == adminSelectedAdminSection) return;
    WidgetsBinding.instance.addPostFrameCallback((_) {
      if (mounted &&
          widget.state.workspace.adminSection == section &&
          adminSelectedAdminSection != section) {
        adminSelectSection(section);
      }
    });
  }
}
