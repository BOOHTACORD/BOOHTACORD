import '../channel_command.dart';
import '../../native_bindings.dart';
import '../../lifecycle/context.dart';

extension RenderAdminChannelSelectionAction on AdminScreenStateContext {
  List<Widget> renderAdminChannelSelection(
    ChannelCategory category,
    GuildChannel? selected,
  ) => [
    DropdownButtonFormField<String>(
      key: ValueKey('channel:${selected?.id}'),
      initialValue: selected?.id,
      isExpanded: true,
      decoration: const InputDecoration(labelText: 'Канал'),
      items: [
        for (final channel in category.channels)
          DropdownMenuItem(value: channel.id, child: Text(channel.name)),
      ],
      onChanged: adminBusy
          ? null
          : (value) => selectTopologyTarget(
              category,
              category.channels.where((item) => item.id == value).firstOrNull,
            ),
    ),
  ];
}
