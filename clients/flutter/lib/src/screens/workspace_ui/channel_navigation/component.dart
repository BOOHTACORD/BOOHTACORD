import '../../../features/workspace/navigation/favorites/preferences.dart';
import '../category/component.dart';
import '../channel_row/component.dart';
import '../native_bindings.dart';
import '../workspace_screen/near_voice/layout.dart';

part 'favorites.dart';

/// Channel list with account-scoped shortcuts for the user's favorite channels.
class WorkspaceChannelNavigation extends StatefulWidget {
  const WorkspaceChannelNavigation({
    super.key,
    required this.state,
    this.onChannelSelected,
  });

  final AppState state;
  final VoidCallback? onChannelSelected;

  @override
  State<WorkspaceChannelNavigation> createState() =>
      _WorkspaceChannelNavigationState();
}

class _WorkspaceChannelNavigationState extends State<WorkspaceChannelNavigation>
    with _ChannelFavorites {
  static const _heading = TextStyle(
    color: GcColors.muted,
    fontSize: 11,
    fontWeight: FontWeight.w700,
    letterSpacing: .4,
  );

  void _selectChannel(GuildChannel channel) {
    if (widget.onChannelSelected != null && channel.kind == ChannelKind.voice) {
      widget.state.enterVoiceChannel(channel);
    } else {
      widget.state.selectChannel(channel);
    }
    widget.onChannelSelected?.call();
  }

  @override
  Widget build(BuildContext context) {
    final topology = widget.state.topology;
    if (topology == null) return const SizedBox.shrink();
    final orderedChannels = topology.categories
        .expand((category) => category.channels)
        .where((channel) => _favoriteIds.contains(channel.id))
        .toList(growable: false);

    return Column(
      crossAxisAlignment: CrossAxisAlignment.stretch,
      children: [
        Row(
          children: [
            const Expanded(
              child: Padding(
                padding: EdgeInsets.symmetric(horizontal: 10),
                child: Text('КАНАЛЫ', style: _heading),
              ),
            ),
            TopologyCreateButton(state: widget.state),
          ],
        ),
        if (orderedChannels.isNotEmpty) ...[
          const Padding(
            padding: EdgeInsets.fromLTRB(10, 12, 10, 5),
            child: Row(
              children: [
                Icon(Icons.star_rounded, size: 14, color: GcColors.accent),
                SizedBox(width: 6),
                Text('ИЗБРАННОЕ', style: _heading),
              ],
            ),
          ),
          for (final channel in orderedChannels)
            WorkspaceChannelRow(
              key: ValueKey('workspace-favorite-shortcut:${channel.id}'),
              state: widget.state,
              channel: channel,
              selected: widget.state.selectedChannel?.id == channel.id,
              voiceConnected: widget.state.voiceChannel?.id == channel.id,
              favorite: true,
              favoriteShortcut: true,
              showObjectMenu: desktopShell(context),
              onFavoriteChanged: desktopShell(context)
                  ? (value) => _toggleFavorite(channel, value)
                  : null,
              onTap: () => _selectChannel(channel),
            ),
          const SizedBox(height: 8),
        ],
        for (final category in topology.categories)
          WorkspaceCategory(
            key: ValueKey('workspace-category:${category.id}'),
            state: widget.state,
            category: category,
            favoriteIds: _favoriteIds,
            onFavoriteChanged: (channel, favorite) =>
                _toggleFavorite(channel, favorite),
            onChannelSelected: widget.onChannelSelected,
          ),
        if (topology.categories.isEmpty)
          const Padding(
            padding: EdgeInsets.all(16),
            child: Text(
              'Каналы пока не созданы.',
              style: TextStyle(color: GcColors.muted),
            ),
          ),
      ],
    );
  }
}
