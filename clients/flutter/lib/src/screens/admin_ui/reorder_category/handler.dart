import '../native_bindings.dart';
import '../lifecycle/context.dart';

mixin AdminScreenStateAdminReorderCategoryBinding on AdminScreenStateContext {
  @override
  Future<void> adminReorderCategory(int direction) =>
      executeAdminReorderCategory(direction);
}

extension AdminScreenStateAdminReorderCategoryBindingAction
    on AdminScreenStateContext {
  Future<void> executeAdminReorderCategory(int direction) async {
    final topology = widget.state.topology;
    final selected = adminCategoryId ?? topology?.categories.firstOrNull?.id;
    if (topology == null || selected == null) return;
    await adminTopologyMutations.actions.reorderCategory(
      selected,
      topology.revision,
      direction,
    );
  }
}
