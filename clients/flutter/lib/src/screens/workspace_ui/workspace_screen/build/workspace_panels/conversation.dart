import '../../near_voice/layout.dart';
import '../../../native_bindings.dart';
import '../../lifecycle/context.dart';
import '../../near_voice/full.dart';
import '../../../main_surface/component.dart';
import '../../../../../widgets/pinned_screen_dock.dart';

extension ConversationSurface on WorkspaceScreenStateContext {
  Widget renderConversation(
    NearLayout near,
    bool pinnedMiniVisible,
    bool showMemberToggle,
    Widget Function() pinnedMiniLayer,
  ) => Stack(
    fit: StackFit.expand,
    children: [
      ExcludeFocus(
        excluding: near.full,
        child: Offstage(
          offstage: near.full,
          child: PinnedScreenDock(
            mini: pinnedMiniVisible && !near.full ? pinnedMiniLayer() : null,
            content: KeyedSubtree(
              key: const ValueKey('workspace-main-surface'),
              child: KeyedSubtree(
                key: workspaceMainSurfaceKey,
                child: WorkspaceMainSurface(
                  state: widget.state,
                  selectedScreenIdentity: workspaceVisibleVoiceScreenIdentity,
                  onSelectScreen: workspaceSelectVoiceScreen,
                  pinnedMiniVisible: pinnedMiniVisible,
                  fullscreenSelection: workspaceFullscreenScreenSelection,
                  onFullscreenSelectionChanged:
                      workspaceSetFullscreenScreenSelection,
                  pinnedScreenIdentity: workspaceVisiblePinnedScreenIdentity,
                  onOpenMembers: showMemberToggle
                      ? workspaceToggleMembers
                      : null,
                  onSearch: workspaceToggleSearch,
                  onCapturePttKey: workspaceBeginPttKeyCapture,
                  capturingPttKey: workspaceCapturingPttKey,
                  onCaptureVoiceShortcut: workspaceBeginVoiceShortcutCapture,
                  capturingVoiceShortcut: workspaceCapturingVoiceShortcut,
                  hardwareKeyboardAvailable:
                      workspaceShortcutAvailability.hardwareKeyboard,
                ),
              ),
            ),
          ),
        ),
      ),
      if (near.full) fullVoiceView(),
    ],
  );
}
