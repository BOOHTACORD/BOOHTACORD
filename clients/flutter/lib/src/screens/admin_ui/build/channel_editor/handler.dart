import '../channel_command.dart';
import '../../native_bindings.dart';
import '../../lifecycle/context.dart';

extension RenderAdminChannelEditorAction on AdminScreenStateContext {
  List<Widget> renderAdminChannelEditor(GuildChannel selectedChannel) => [
    TextField(
      controller: adminChannelRename,
      enabled: !adminBusy,
      maxLength: 80,
      decoration: const InputDecoration(labelText: 'Новое имя канала'),
    ),
    TextField(
      controller: adminChannelDescription,
      enabled: !adminBusy,
      maxLength: 200,
      maxLines: 2,
      decoration: const InputDecoration(
        labelText: 'Описание канала',
        hintText: 'Кратко объясните назначение канала',
      ),
    ),
    Align(
      alignment: Alignment.centerLeft,
      child: OutlinedButton(
        onPressed: channelCommand(() => adminRenameChannel(selectedChannel)),
        child: const Text('Переименовать канал'),
      ),
    ),
    Align(
      alignment: Alignment.centerLeft,
      child: OutlinedButton(
        onPressed: channelCommand(
          () => adminSaveChannelDescription(selectedChannel),
        ),
        child: const Text('Сохранить описание'),
      ),
    ),
  ];
}
