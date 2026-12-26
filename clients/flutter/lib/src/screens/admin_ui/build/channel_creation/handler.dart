import '../channel_command.dart';
import '../../native_bindings.dart';
import '../../lifecycle/context.dart';

extension RenderAdminChannelCreationAction on AdminScreenStateContext {
  List<Widget> renderAdminChannelCreation(List<ChannelCategory> categories) {
    final id = adminCreateCategoryId ?? categories.firstOrNull?.id;
    final destination = categories.where((item) => item.id == id).firstOrNull;
    final create = destination == null
        ? null
        : channelCommand(adminCreateChannel);
    return [
      DropdownButtonFormField<String>(
        key: ValueKey('create-target:${destination?.id}'),
        initialValue: destination?.id,
        decoration: const InputDecoration(
          labelText: 'Раздел для нового канала',
        ),
        isExpanded: true,
        items: [
          for (final category in categories)
            DropdownMenuItem(value: category.id, child: Text(category.name)),
        ],
        onChanged: adminBusy
            ? null
            : (value) => adminMutateView(() {
                adminFeedbackTask = null;
                adminCreateCategoryId = value;
              }),
      ),
      TextField(
        controller: adminChannelName,
        enabled: create != null,
        maxLength: 80,
        decoration: const InputDecoration(labelText: 'Новый канал'),
        onSubmitted: (_) => create?.call(),
      ),
      DropdownButtonFormField<ChannelKind>(
        initialValue: adminChannelKind,
        isExpanded: true,
        decoration: const InputDecoration(labelText: 'Тип канала'),
        items: const [
          DropdownMenuItem(value: ChannelKind.voice, child: Text('Голосовой')),
          DropdownMenuItem(value: ChannelKind.text, child: Text('Текстовый')),
        ],
        onChanged: adminBusy
            ? null
            : (value) {
                if (value != null) {
                  adminMutateView(() {
                    adminFeedbackTask = null;
                    adminChannelKind = value;
                  });
                }
              },
      ),
      const SizedBox(height: 12),
      if (destination != null)
        Text(
          '${adminChannelKind == ChannelKind.text ? "Текстовый" : "Голосовой"} канал · раздел «${destination.name}»',
        ),
      Align(
        alignment: Alignment.centerLeft,
        child: ActionButton(onPressed: create, label: 'Создать канал'),
      ),
    ];
  }
}
