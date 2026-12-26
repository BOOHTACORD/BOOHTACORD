import '../channel_command.dart';
import '../../native_bindings.dart';
import '../../lifecycle/context.dart';

extension RenderAdminCategoryCreationAction on AdminScreenStateContext {
  List<Widget> renderAdminCategoryCreation() {
    final create = channelCommand(adminCreateCategory);
    return [
      TextField(
        controller: adminCategoryName,
        enabled: !adminBusy,
        maxLength: 80,
        decoration: const InputDecoration(labelText: 'Новый раздел'),
        onSubmitted: (_) => create?.call(),
      ),
      Align(
        alignment: Alignment.centerLeft,
        child: ActionButton(onPressed: create, label: 'Создать раздел'),
      ),
      const Divider(height: 32),
    ];
  }
}
