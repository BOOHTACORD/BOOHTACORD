import '../../native_bindings.dart';
import '../lifecycle/context.dart';

enum ChannelCommand { enter, favorite, remove }

Future<ChannelCommand?> showChannelCommands(
  BuildContext context,
  GuildChannel channel, {
  required bool canManage,
  required bool? favorite,
}) {
  final overlay = Overlay.of(context).context.findRenderObject()! as RenderBox;
  final row = context.findRenderObject()! as RenderBox;
  final point = row.localToGlobal(
    row.size.bottomLeft(Offset.zero),
    ancestor: overlay,
  );
  final voice = channel.kind == ChannelKind.voice;
  return showMenu<ChannelCommand>(
    context: context,
    requestFocus: true,
    semanticLabel: 'Действия с каналом ${channel.name}',
    position: RelativeRect.fromRect(
      point & Size.zero,
      Offset.zero & overlay.size,
    ),
    items: [
      PopupMenuItem(
        value: ChannelCommand.enter,
        child: Text(voice ? 'Перейти в канал' : 'Открыть канал'),
      ),
      if (favorite != null)
        PopupMenuItem(
          value: ChannelCommand.favorite,
          child: Text(
            favorite ? 'Убрать из избранного' : 'Добавить в избранное',
          ),
        ),
      if (canManage) ...[
        const PopupMenuDivider(),
        PopupMenuItem(
          value: ChannelCommand.remove,
          child: Text(
            voice ? 'Закрыть…' : 'Архивировать…',
            style: const TextStyle(color: GcColors.dangerText),
          ),
        ),
      ],
    ],
  );
}

// A shortcut can disappear while the popup is open or when removing a favorite.
VoidCallback channelFocusReturn(BuildContext context, ChannelRowFocus row) {
  final route = ModalRoute.of(context);
  final nodes = FocusScope.of(context).traversalDescendants
      .whereType<ChannelRowFocus>()
      .toList();
  final index = nodes.indexOf(row);
  return () {
    WidgetsBinding.instance.addPostFrameCallback((_) {
      if (route?.isCurrent != true) return;
      if (row.context?.mounted == true && row.canRequestFocus) {
        row.requestFocus();
        return;
      }
      for (var distance = 1; distance <= nodes.length; distance++) {
        for (final i in [index + distance, index - distance]) {
          if (i < 0 || i >= nodes.length) continue;
          final candidate = nodes[i];
          if (candidate.context?.mounted == true && candidate.canRequestFocus) {
            candidate.requestFocus();
            return;
          }
        }
      }
    });
  };
}
