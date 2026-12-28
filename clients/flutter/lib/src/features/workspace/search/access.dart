import '../../../models.dart';
import '../lifecycle/controller.dart';

// Only reconcile a successful, current directory response. A network error
// cannot establish that an existing search target disappeared.
extension WorkspaceSearchAccess on WorkspaceController {
  bool reconcileSearchChannels(ChannelTopology next) {
    final visible = {
      for (final category in next.categories)
        for (final channel in category.channels)
          if (channel.kind == ChannelKind.text) channel.id,
    };
    final removed = {
      for (final category in topology?.categories ?? const <ChannelCategory>[])
        for (final channel in category.channels)
          if (channel.kind == ChannelKind.text && !visible.contains(channel.id))
            channel.id,
    };
    return _forget(removed, SearchMessageKind.channel);
  }

  bool reconcileSearchDirects(List<DirectConversation> next) {
    final peers = {for (final item in next) item.id: item.participantId};
    final removed = {
      for (final item in directMessages)
        if (peers[item.id] != item.participantId) item.id,
    };
    if (removed.contains(selectedDirectMessage?.id)) {
      selectedDirectMessage = null;
      effects.clearDirect();
    }
    return _forget(removed, SearchMessageKind.directMessage);
  }

  bool _forget(Set<String> removed, SearchMessageKind kind) {
    if (removed.isEmpty) return false;
    final direct = kind == SearchMessageKind.directMessage;
    final prefix = direct ? 'dm' : 'channel';
    for (final id in removed) {
      searchSessions.remove('$prefix:$id');
    }
    if (direct && removed.contains(searchOriginDirectMessage?.id)) {
      searchOriginDirectMessage = null;
    }
    if (!direct && removed.contains(searchOriginChannel?.id)) {
      searchOriginChannel = null;
    }
    // A cross-conversation result page may include any removed conversation.
    // Invalidate it before the outgoing widget can save or accept a stale page.
    if (workspacePanel == WorkspacePanel.search) searchSessionEpoch++;
    final target = searchContextMessage;
    if (target?.kind == kind && removed.contains(target?.conversationId)) {
      searchContextSequence++;
      searchContextMessage = null;
      searchContextTextMessages = const [];
      searchContextDirectMessages = const [];
      loadingSearchContext = false;
      searchContextError = direct
          ? 'Личный диалог больше недоступен.'
          : 'Найденный канал больше недоступен.';
    }
    return true;
  }
}
