import '../lifecycle/controller.dart';
import 'session.dart';
import '../../../models.dart';

extension WorkspaceSearchNavigation on WorkspaceController {
  void openSearchPanel({bool currentConversation = false, bool pins = false}) {
    cancelDirectOpen();
    searchSessionEpoch++;
    searchPinsRequested =
        pins &&
        selectedDirectMessage == null &&
        selectedChannel?.kind == ChannelKind.text;
    if (currentConversation) {
      final direct = selectedDirectMessage;
      final key = direct != null
          ? 'dm:${direct.id}'
          : selectedChannel == null
          ? null
          : 'channel:${selectedChannel!.id}';
      if (key != null) {
        final old = searchSessions[key];
        searchSessions[key] = WorkspaceSearchSession(
          navigationQuery: old?.navigationQuery ?? '',
          query: old?.query ?? '',
          scope: 'current',
          scrollOffset: old?.scope == 'current' ? old!.scrollOffset : 0,
          shouldSearch: old?.scope == 'current' && old!.shouldSearch,
        );
      }
    }
    restoreSearchLauncherFocus = !currentConversation;
    searchContextSequence++;
    searchOriginChannel = selectedChannel;
    searchOriginDirectMessage = selectedDirectMessage;
    searchContextMessage = null;
    searchContextHeading = 'Контекст найденного сообщения';
    searchContextTextMessages = const [];
    searchContextDirectMessages = const [];
    searchContextError = null;
    workspacePanel = WorkspacePanel.search;
    changed();
  }

  void closeSearchPanel({bool? restoreLauncherFocus}) {
    restoreSearchLauncherFocus =
        restoreLauncherFocus ?? restoreSearchLauncherFocus;
    searchContextSequence++;
    loadingSearchContext = false;
    searchContextHeading = 'Контекст найденного сообщения';
    if (workspacePanel == WorkspacePanel.search) {
      workspacePanel = WorkspacePanel.none;
    }
    searchOriginChannel = null;
    searchOriginDirectMessage = null;
    changed();
  }

  Future<void> returnFromSearchContext({bool reopen = false}) async {
    final sequence = ++searchContextSequence;
    final ticket = scope.capture();
    final epoch = searchSessionEpoch;
    final channel = searchOriginChannel;
    final directMessage = searchOriginDirectMessage;
    loadingSearchContext = false;
    searchOriginChannel = null;
    searchOriginDirectMessage = null;
    searchContextMessage = null;
    searchContextHeading = 'Контекст найденного сообщения';
    searchContextTextMessages = const [];
    searchContextDirectMessages = const [];
    searchContextError = null;
    workspacePanel = WorkspacePanel.none;
    if (channel != null) {
      final current = topology?.categories
          .expand((c) => c.channels)
          .where((c) => c.id == channel.id && c.kind == channel.kind)
          .firstOrNull;
      if (current == null) {
        searchSessions.remove('channel:${channel.id}');
        changed();
        return;
      }
      await selectChannel(current);
    } else if (directMessage != null) {
      final current = directMessages
          .where(
            (dm) =>
                dm.id == directMessage.id &&
                dm.participantId == directMessage.participantId,
          )
          .firstOrNull;
      if (current == null) {
        searchSessions.remove('dm:${directMessage.id}');
        changed();
        return;
      }
      await openDirectConversation(current);
    } else {
      // Escape must not reopen search after its origin was removed.
      changed();
      return;
    }
    if (reopen &&
        accepts(ticket) &&
        sequence == searchContextSequence &&
        searchSessionEpoch == epoch &&
        workspacePanel == WorkspacePanel.none &&
        selectedChannel?.id == channel?.id &&
        selectedDirectMessage?.id == directMessage?.id &&
        selectedDirectMessage?.participantId == directMessage?.participantId) {
      openSearchPanel();
    }
  }
}
