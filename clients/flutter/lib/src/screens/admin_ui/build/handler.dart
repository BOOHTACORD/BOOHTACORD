import 'shell_header/handler.dart';
import 'shell_content/handler.dart';
import '../native_bindings.dart';
import '../lifecycle/context.dart';
import '../../../features/admin/accessibility/surface.dart';

mixin AdminScreenStateBuildBinding on AdminScreenStateContext {
  @override
  Widget build(BuildContext context) => executeAdminBuild(context);
}

extension AdminScreenStateBuildBindingAction on AdminScreenStateContext {
  Widget executeAdminBuild(BuildContext context) {
    final width = MediaQuery.sizeOf(context).width;
    final compact = width < GcLayout.mobileBreakpoint;
    final categories =
        widget.state.topology?.categories ?? const <ChannelCategory>[];
    final selectedId = adminCategoryId ?? categories.firstOrNull?.id;
    final selectedCategory = categories
        .where((item) => item.id == selectedId)
        .firstOrNull;
    final expandedCategoryId =
        selectedId != null &&
            !adminCollapsedTopologyCategories.contains(selectedId)
        ? selectedId
        : null;
    final channels = selectedCategory?.channels ?? const <GuildChannel>[];
    final selectedChannel = channels
        .where((item) => item.id == adminChannelId)
        .firstOrNull;
    return AdminAccessibleSurface(
      onClose:
          widget.onClose ??
          () => widget.state.toggleWorkspacePanel(WorkspacePanel.none),
      child: Material(
        color: GcColors.content,
        child: Column(
          children: [
            ...renderAdminShellHeader(compact),
            ...renderAdminShellContent(
              compact,
              width,
              categories,
              expandedCategoryId,
              selectedCategory,
              selectedChannel,
            ),
          ],
        ),
      ),
    );
  }
}
