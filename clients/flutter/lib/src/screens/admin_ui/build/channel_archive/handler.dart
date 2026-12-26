import '../channel_command.dart';
import '../../native_bindings.dart';
import '../../lifecycle/context.dart';

extension RenderAdminChannelArchiveAction on AdminScreenStateContext {
  List<Widget> renderAdminChannelArchive(
    ChannelCategory category,
    GuildChannel? channel,
  ) => [
    if (channel == null && category.channels.isNotEmpty)
      const Text('Можно удалить только пустой раздел.'),
    Align(
      alignment: Alignment.centerLeft,
      child: OutlinedButton(
        onPressed: channel != null
            ? channelCommand(() => adminArchiveTextChannel([channel]))
            : category.channels.isEmpty
            ? channelCommand(() => adminDeleteCategory(category))
            : null,
        child: Text(
          channel != null ? 'Архивировать канал' : 'Удалить пустой раздел',
        ),
      ),
    ),
  ];
}
