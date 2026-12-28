import '../../../models.dart';
import '../lifecycle/controller.dart';

final _directRequests = Expando<Object>();

extension WorkspaceNavigation on WorkspaceController {
  // A return to the same panel or conversation is still a new user choice.
  void cancelDirectOpen() => _directRequests[this] = null;

  bool Function() beginDirectOpen() {
    final request = Object();
    _directRequests[this] = request;
    final owner = api.transport.session.telemetry.snapshot();
    final ticket = scope.capture();
    final panel = workspacePanel;
    final selection = selectionRevision;
    final section = navigationSection;
    return () =>
        accepts(ticket) &&
        _directRequests[this] == request &&
        api.transport.session.telemetry.current(owner) &&
        panel == workspacePanel &&
        section == navigationSection &&
        selection == selectionRevision;
  }

  void toggleWorkspacePanel(WorkspacePanel panel) {
    final next = workspacePanel == panel ? WorkspacePanel.none : panel;
    if (workspacePanel != next) cancelDirectOpen();
    workspacePanel = next;
    effects.error(null);
    if (workspacePanel == WorkspacePanel.audio) {
      lastSettingsAudio = true;
      effects.audioPanelOpened?.call();
    } else if (workspacePanel == WorkspacePanel.profile) {
      lastSettingsAudio = false;
    }
    changed();
  }

  Future<void> showDirectMessages() async {
    if (!accepts(scope.capture())) return;
    cancelDirectOpen();
    effects.invalidateText();
    workspacePanel = WorkspacePanel.none;
    navigationSection = NavigationSection.directMessages;
    selectedChannel = null;
    effects.error(null);
    changed();
    await refreshDirectMessages();
  }

  void showChannels() {
    cancelDirectOpen();
    workspacePanel = WorkspacePanel.none;
    navigationSection = NavigationSection.channels;
    selectedDirectMessage = null;
    effects.clearDirect();
    selectedChannel ??= topology?.categories
        .expand((category) => category.channels)
        .where((channel) => channel.kind == ChannelKind.text)
        .firstOrNull;
    changed();
  }

  Future<void> selectChannel(
    GuildChannel channel, {
    bool Function()? socketCurrent,
  }) async {
    if (!accepts(scope.capture())) return;
    if (socketCurrent == null) cancelDirectOpen();
    workspacePanel = WorkspacePanel.none;
    navigationSection = NavigationSection.channels;
    selectedDirectMessage = null;
    selectedChannel = channel;
    await effects.selectChannel(channel, socketCurrent: socketCurrent);
  }

  Future<void> openDirectConversation(DirectConversation conversation) async {
    if (!accepts(scope.capture())) return;
    cancelDirectOpen();
    effects.invalidateText();
    workspacePanel = WorkspacePanel.none;
    navigationSection = NavigationSection.directMessages;
    selectedDirectMessage = conversation;
    selectedChannel = null;
    await effects.openDirect(conversation);
  }
}
