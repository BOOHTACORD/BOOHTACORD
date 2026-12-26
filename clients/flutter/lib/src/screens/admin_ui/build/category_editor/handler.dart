import '../channel_command.dart';
import '../../native_bindings.dart';
import '../../lifecycle/context.dart';

extension RenderAdminCategoryEditorAction on AdminScreenStateContext {
  List<Widget> renderAdminCategoryEditor(ChannelCategory selectedCategory) => [
    TextField(
      controller: adminCategoryRename,
      enabled: !adminBusy,
      maxLength: 80,
      decoration: const InputDecoration(labelText: 'Новое название раздела'),
    ),
    Align(
      alignment: Alignment.centerLeft,
      child: OutlinedButton(
        onPressed: channelCommand(() => adminRenameCategory(selectedCategory)),
        child: const Text('Переименовать раздел'),
      ),
    ),
  ];
}
