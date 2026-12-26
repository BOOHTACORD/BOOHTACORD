import '../lifecycle/context.dart';
import '../native_bindings.dart';
import '../topology_state/fields.dart';
import 'category_creation/handler.dart';
import 'category_selection/handler.dart';
import 'category_editor/handler.dart';
import 'channel_archive/handler.dart';
import 'channel_creation/handler.dart';
import 'channel_editor/handler.dart';
import 'channel_move/handler.dart';
import 'voice_admission/handler.dart';

extension AdminChannelTasks on AdminScreenStateContext {
  Widget renderAdminChannelTasks(
    List<ChannelCategory> categories,
    String? expandedCategoryId,
    ChannelCategory? category,
    GuildChannel? channel,
  ) {
    final missing =
        category == null || (adminChannelId != null && channel == null);
    final target = missing
        ? 'Выберите раздел или канал.'
        : channel == null
        ? 'Раздел «${category.name}»'
        : '${channel.kind == ChannelKind.text ? 'Текстовый' : 'Голосовой'} канал «${channel.name}» · раздел «${category.name}»';
    return ListView(
      key: const PageStorageKey('admin-channel-tasks'),
      padding: EdgeInsets.fromLTRB(adminContentInset, 0, adminContentInset, 24),
      children: [
        adminSection(
          title: 'Управление каналами',
          child: Material(
            color: GcColors.surface,
            child: Column(
              crossAxisAlignment: CrossAxisAlignment.stretch,
              children: [
                ...renderAdminCategorySelection(
                  categories,
                  expandedCategoryId,
                  category,
                  channel,
                ),
                for (final task in AdminChannelTask.values) ...[
                  const Divider(),
                  _header(task),
                  if (adminOpenTask == task) ...[
                    if (task != AdminChannelTask.create)
                      Text(
                        target,
                        style: const TextStyle(fontWeight: FontWeight.w600),
                      ),
                    if (task == adminFeedbackTask &&
                        (adminBusy ||
                            adminError != null ||
                            adminStatus != null))
                      Semantics(
                        liveRegion: true,
                        child: Text(
                          adminBusy
                              ? 'Выполняем действие…'
                              : adminError ?? adminStatus!,
                          style: TextStyle(
                            color: adminBusy
                                ? null
                                : adminError != null
                                ? GcColors.dangerText
                                : GcColors.success,
                          ),
                        ),
                      ),
                    const SizedBox(height: 8),
                    if (task == AdminChannelTask.create) ...[
                      ...renderAdminCategoryCreation(),
                      ...renderAdminChannelCreation(categories),
                    ] else if (!missing)
                      ...switch (task) {
                        AdminChannelTask.edit =>
                          channel == null
                              ? renderAdminCategoryEditor(category)
                              : renderAdminChannelEditor(channel),
                        AdminChannelTask.move => renderAdminChannelMove(
                          categories,
                          category,
                          channel,
                        ),
                        AdminChannelTask.danger =>
                          channel?.kind == ChannelKind.voice
                              ? renderAdminVoiceAdmission(channel!)
                              : renderAdminChannelArchive(category, channel),
                        AdminChannelTask.create => <Widget>[],
                      },
                  ],
                ],
              ],
            ),
          ),
        ),
      ],
    );
  }

  Widget _header(AdminChannelTask task) {
    final expanded = adminOpenTask == task;
    return Semantics(
      key: ValueKey('admin-task-${task.name}'),
      button: true,
      expanded: expanded,
      child: ListTile(
        contentPadding: EdgeInsets.zero,
        title: Text(task.title),
        trailing: Icon(expanded ? Icons.expand_less : Icons.expand_more),
        onTap: adminBusy
            ? null
            : () =>
                  adminMutateView(() => adminOpenTask = expanded ? null : task),
      ),
    );
  }
}
