import '../channel_command.dart';
import '../../native_bindings.dart';
import '../../lifecycle/context.dart';

extension RenderAdminChannelMoveAction on AdminScreenStateContext {
  List<Widget> renderAdminChannelMove(
    List<ChannelCategory> categories,
    ChannelCategory category,
    GuildChannel? channel,
  ) {
    final target = categories
        .where((item) => item.id == adminMoveTargetCategoryId)
        .firstOrNull;
    final index = channel == null
        ? categories.indexOf(category)
        : category.channels.indexOf(channel);
    final length = channel == null
        ? categories.length
        : category.channels.length;
    return [
      Wrap(
        spacing: 8,
        children: [
          for (final direction in [-1, 1])
            OutlinedButton(
              onPressed: index + direction < 0 || index + direction >= length
                  ? null
                  : channelCommand(
                      () => channel == null
                          ? adminReorderCategory(direction)
                          : adminReorderChannel(direction),
                    ),
              child: Text(
                '${channel == null ? 'Раздел' : 'Канал'} ${direction < 0 ? 'выше' : 'ниже'}',
              ),
            ),
        ],
      ),
      if (channel != null) ...[
        DropdownButtonFormField<String>(
          key: ValueKey('move-target:${target?.id}'),
          initialValue: target?.id,
          isExpanded: true,
          decoration: const InputDecoration(labelText: 'В раздел'),
          items: [
            for (final item in categories)
              DropdownMenuItem(value: item.id, child: Text(item.name)),
          ],
          onChanged: adminBusy
              ? null
              : (value) => adminMutateView(() {
                  adminFeedbackTask = null;
                  adminMoveTargetCategoryId = value;
                }),
        ),
        if (target != null) Text('В раздел «${target.name}»'),
        Align(
          alignment: Alignment.centerLeft,
          child: OutlinedButton(
            onPressed: target == null || category.id == target.id
                ? null
                : channelCommand(adminMoveChannel),
            child: const Text('Перенести канал'),
          ),
        ),
      ],
    ];
  }
}
