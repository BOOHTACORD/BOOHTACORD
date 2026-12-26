import '../channel_command.dart';
import '../channel_selection/handler.dart';
import '../../native_bindings.dart';
import '../../lifecycle/context.dart';

extension RenderAdminCategorySelectionAction on AdminScreenStateContext {
  List<Widget> renderAdminCategorySelection(
    List<ChannelCategory> categories,
    String? expandedCategoryId,
    ChannelCategory? selectedCategory,
    GuildChannel? selectedChannel,
  ) => [
    TopologyTree(
      categories: categories,
      selectedCategoryId: expandedCategoryId,
      selectedChannelId: selectedChannel?.id,
      onCategorySelected: (category) {
        if (adminBusy) return;
        if (category.id == expandedCategoryId) {
          adminCollapsedTopologyCategories.add(category.id);
        } else {
          adminCollapsedTopologyCategories.remove(category.id);
        }
        selectTopologyTarget(category, null);
      },
      onChannelSelected: (channel) =>
          selectTopologyTarget(selectedCategory, channel),
    ),
    const SizedBox(height: 16),
    DropdownButtonFormField<String>(
      key: ValueKey('category:${selectedCategory?.id}'),
      initialValue: selectedCategory?.id,
      isExpanded: true,
      decoration: const InputDecoration(labelText: 'Раздел'),
      items: [
        for (final category in categories)
          DropdownMenuItem(value: category.id, child: Text(category.name)),
      ],
      onChanged: adminBusy
          ? null
          : (value) {
              adminCollapsedTopologyCategories.remove(value);
              selectTopologyTarget(
                categories.where((item) => item.id == value).firstOrNull,
                null,
              );
            },
    ),
    if (selectedCategory != null)
      ...renderAdminChannelSelection(selectedCategory, selectedChannel),
  ];
}
