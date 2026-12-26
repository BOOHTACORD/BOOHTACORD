import '../../native_bindings.dart';
import '../../../../features/realtime/lifecycle/voice_activity_heartbeat.dart';
import '../../../../features/realtime/system_activity/poller.dart';

import 'widget.dart';

abstract class WorkspaceScreenStateContext extends State<WorkspaceScreen>
    with WidgetsBindingObserver, WindowListener {
  late VoiceActivityHeartbeat workspaceVoiceActivityHeartbeat;
  SystemActivityPoller? workspaceSystemActivity;
  final workspaceMainSurfaceKey = GlobalKey(
    debugLabel: 'workspace-main-content',
  );
  final workspacePinnedMiniKey = GlobalKey(debugLabel: 'workspace-pinned-mini');
  bool workspaceNearWanted = true;
  String? workspaceFullVoice;
  int? workspaceFullOrigin;
  bool workspaceDesktop = false;
  final workspaceCommandGroup = FocusNode(debugLabel: 'conversation-commands');
  final workspaceNearTrigger = FocusNode(debugLabel: 'near-trigger');
  final workspaceNearExpand = FocusNode(debugLabel: 'near-expand');
  final workspaceNearFocus = FocusNode(debugLabel: 'near-pane');
  bool workspaceShowMobileSidebar = false;
  bool workspaceInitialNavigationApplied = false;
  bool workspaceShowMembersDrawer = false;
  bool workspaceCapturingPttKey = false;
  String? workspaceCapturingVoiceShortcut;
  final workspaceShortcutAvailability = ShortcutAvailability();
  String? workspaceShortcutAccount;
  String? workspaceSelectedScreenIdentity;
  String? workspaceScreenWaitingToRestart;
  String? workspacePinnedScreenIdentity;
  ScreenFullscreenSelection? workspaceFullscreenScreenSelection;
  String? workspaceScreenSelectionVoiceChannelId;
  late ScreenSharePhase workspaceLastObservedScreenSharePhase;
  FocusNode? workspaceDrawerReturnFocus;
  FocusNode? workspaceWorkspacePanelReturnFocus;
  final workspaceSearchTriggerFocus = FocusNode(
    debugLabel: 'workspace-search-trigger',
  );
  WorkspacePanel? workspaceLastWorkspacePanel;
  String? get workspaceVisibleVoiceScreenIdentity;
  String? get workspaceVisiblePinnedScreenIdentity;
  String? get workspaceMiniScreenIdentity {
    final selected = workspaceSelectedScreenIdentity;
    return selected != null && selected.isNotEmpty
        ? selected
        : workspaceScreenWaitingToRestart;
  }

  void workspaceWorkspaceChanged();
  void workspaceSelectVoiceScreen(String? identity);
  void workspaceStopWatchingPinnedScreen();
  void workspaceSetFullscreenScreenSelection(
    ScreenFullscreenSelection? selection,
  );
  bool workspaceHandleHardwareKey(KeyEvent event);
  bool workspaceHandleVoiceShortcut(KeyDownEvent event);
  void workspaceToggleSearch();
  bool workspaceHandleSearchShortcut();
  void workspaceCloseDrawers();
  void workspaceCloseScrim();
  bool workspaceHandleEscape();
  void workspaceToggleNavigation();
  void workspaceToggleMembers();
  bool get workspaceTextInputFocused;
  void workspaceBeginPttKeyCapture();
  void workspaceBeginVoiceShortcutCapture(String action);
  void workspaceSetShortcutForeground(bool foreground);
  void workspaceMutateView(VoidCallback action) => setState(action);
}
