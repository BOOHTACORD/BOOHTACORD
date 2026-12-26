import '../lifecycle/controller.dart';
import 'session.dart';
import '../../../models.dart';

extension WorkspaceSearchNavigation on WorkspaceController {
  void openSearchPanel({bool currentConversation = false, bool pins = false}) {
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
    searchOriginChannel = null;
    searchOriginDirectMessage = null;
    searchContextMessage = null;
    searchContextHeading = 'Контекст найденного сообщения';
    searchContextTextMessages = const [];
    searchContextDirectMessages = const [];
    searchContextError = null;
    workspacePanel = WorkspacePanel.none;
    if (channel != null &&
        topology != null &&
        !topology!.categories
            .expand((c) => c.channels)
            .any((c) => c.id == channel.id)) {
      searchSessions.remove('channel:${channel.id}');
      changed();
      return;
    }
    if (directMessage != null &&
        !directMessages.any((dm) => dm.id == directMessage.id)) {
      searchSessions.remove('dm:${directMessage.id}');
      changed();
      return;
    }
    if (channel != null) {
      await selectChannel(channel);
    } else if (directMessage != null) {
      await openDirectConversation(directMessage);
    } else {
      changed();
    }
    if (reopen &&
        accepts(ticket) &&
        sequence == searchContextSequence &&
        searchSessionEpoch == epoch &&
        workspacePanel == WorkspacePanel.none &&
        selectedChannel?.id == channel?.id &&
        selectedDirectMessage?.id == directMessage?.id) {
      openSearchPanel();
    }
  }
}
