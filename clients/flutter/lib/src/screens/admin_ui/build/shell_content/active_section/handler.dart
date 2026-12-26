import '../../channel_tasks.dart';
import '../../../native_bindings.dart';
import '../../../lifecycle/context.dart';

extension RenderAdminActiveSectionAction on AdminScreenStateContext {
  List<Widget> renderAdminActiveSection(
    List<ChannelCategory> categories,
    String? expandedCategoryId,
    ChannelCategory? selectedCategory,
    GuildChannel? selectedChannel,
  ) => [
    Expanded(
      child: adminSelectedAdminSection == AdminSection.guild
          ? AdminGuildSettings(
              api: widget.state.api,
              channels:
                  widget.state.topology?.categories
                      .expand((category) => category.channels)
                      .toList() ??
                  [],
              onSaved: widget.state.guildProfile.refresh,
            )
          : adminSelectedAdminSection == AdminSection.roles
          ? RolePermissionsPanel(
              api: widget.state.api,
              onSaved: widget.state.permissions.refresh,
            )
          : adminSelectedAdminSection == AdminSection.audit
          ? adminBuildAuditPanel()
          : adminSelectedAdminSection == AdminSection.media
          ? adminBuildMediaPanel()
          : adminSelectedAdminSection == AdminSection.readiness
          ? AdminReadinessPanel(api: widget.state.api)
          : adminSelectedAdminSection == AdminSection.members
          ? adminBuildMembersPanel()
          : renderAdminChannelTasks(
              categories,
              expandedCategoryId,
              selectedCategory,
              selectedChannel,
            ),
    ),
  ];
}
