import '../../native_bindings.dart';
import '../lifecycle/context.dart';
import 'popup.dart';
import '../../../../widgets/topology_actions/confirmed_target.dart';

extension ChannelCommands on WorkspaceChannelRowStateContext {
  KeyEventResult channelMenuKey(FocusNode _, KeyEvent event) {
    final key = event.logicalKey;
    if (key != LogicalKeyboardKey.contextMenu &&
        !(key == LogicalKeyboardKey.f10 &&
            HardwareKeyboard.instance.isShiftPressed)) {
      return KeyEventResult.ignored;
    }
    if (event is KeyDownEvent) openChannelMenu();
    return KeyEventResult.handled;
  }

  Widget channelMenuButton() {
    final id = widget.channel.id + (widget.favoriteShortcut ? ':favorite' : '');
    return Visibility(
      key: ValueKey('topology-object-menu-visibility:$id'),
      visible: workspaceShowObjectMenu,
      maintainState: true,
      maintainAnimation: true,
      maintainSize: true,
      child: IconButton(
        key: ValueKey('topology-object-menu:$id'),
        tooltip: 'Действия с каналом: ${widget.channel.name}',
        padding: EdgeInsets.zero,
        constraints: const BoxConstraints.tightFor(width: 32, height: 32),
        onPressed: openChannelMenu,
        icon: const Icon(Icons.more_horiz, size: 18),
      ),
    );
  }

  Future<void> openChannelMenu() async {
    if (channelMenuOpen) return;
    final state = widget.state;
    final account = state.user?.accountId;
    final channel = widget.channel;
    final revision = state.topology?.revision;
    if (account == null || revision == null) return;
    final origin = state.serverUrl;
    final session = state.permissions.scope.capture();
    final shortcut = widget.favoriteShortcut;
    final favorite = widget.favorite;
    final permission = state.permissions.snapshot?.revision;
    bool valid() =>
        mounted &&
        session.isActive &&
        identical(widget.state, state) &&
        state.user?.accountId == account &&
        state.serverUrl == origin &&
        widget.channel.id == channel.id &&
        widget.favoriteShortcut == shortcut &&
        state.permissions.snapshot?.revision == permission &&
        confirmedTopologyTargetIsCurrent(state.topology, channel, revision);
    bool manage() =>
        state.permissions.snapshot?.accountId == account &&
        canDeleteChannel(state, channel);
    if (!valid()) return;
    final restore = channelFocusReturn(context, channelFocus);
    var restoreFocus = true;
    channelMenuOpen = true;
    channelFocus.requestFocus();
    try {
      final result = await showChannelCommands(
        context,
        channel,
        canManage: manage(),
        favorite: widget.onFavoriteChanged == null ? null : favorite,
      );
      if (!valid()) return;
      switch (result) {
        case ChannelCommand.enter:
          restoreFocus = false;
          widget.onTap();
        case ChannelCommand.favorite:
          if (favorite == widget.favorite) {
            widget.onFavoriteChanged?.call(!favorite);
          }
        case ChannelCommand.remove:
          if (manage() && mounted) {
            await deleteTopologyTarget(context, state, channel);
          }
        case null:
          break;
      }
    } finally {
      channelMenuOpen = false;
      if (restoreFocus &&
          session.isActive &&
          state.user?.accountId == account) {
        restore();
      }
    }
  }
}
