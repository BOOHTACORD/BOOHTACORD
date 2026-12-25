import '../../../models.dart';
import '../lifecycle/controller.dart';
import 'ownership.dart';

extension WorkspaceTopology on WorkspaceController {
  Future<void> refreshTopology({bool strict = false}) async {
    final ticket = scope.capture();
    if (!accepts(ticket)) return;
    final owner = topologyRefreshOwner(this);
    final sequence = owner.begin(realtime: strict);
    bool current() => accepts(ticket) && owner.current(sequence);
    try {
      final result = await api.topology();
      if (!current()) return;
      topology = result;
      final all = result.categories.expand((category) => category.channels);
      if (selectedChannel != null &&
          !all.any((channel) => channel.id == selectedChannel!.id)) {
        effects.invalidateText();
        selectedChannel = null;
        effects.clearText();
      }
      final previous = selectedChannel;
      selectedChannel = all.where((c) => c.id == previous?.id).firstOrNull;
      if (navigationSection == NavigationSection.channels) {
        selectedChannel ??= all
            .where((channel) => channel.kind == ChannelKind.text)
            .firstOrNull;
      }
      if (previous == null && selectedChannel?.kind == ChannelKind.text) {
        // Refresh the underlying history without navigating away from an editor.
        final select =
            workspacePanel == WorkspacePanel.profile ||
                workspacePanel == WorkspacePanel.admin
            ? effects.selectChannel
            : selectChannel;
        await select(selectedChannel!, socketCurrent: strict ? current : null);
      }
    } catch (cause) {
      if (strict && current()) rethrow;
      if (current()) effects.error(effects.message(cause));
    } finally {
      owner.finish(sequence);
    }
    if (current()) changed();
  }

  void invalidateRealtimeTopology() => topologyRefreshOwner(this).socketEnd();
}
