import '../../native_bindings.dart';
import '../lifecycle/context.dart';

class NearLayout {
  const NearLayout(this.available, this.full, this.width, this.expanded);
  final bool available;
  final bool full;
  final double width;
  final bool expanded;
  bool get canExpand => width > 0;
}

bool desktopShell(BuildContext context) => switch (Theme.of(context).platform) {
  TargetPlatform.windows ||
  TargetPlatform.macOS ||
  TargetPlatform.linux => true,
  _ => false,
};

extension NearVoicePolicy on WorkspaceScreenStateContext {
  bool get voiceWithChat {
    final s = widget.state;
    return s.voiceChannel != null &&
        s.voicePhase != VoicePhase.idle &&
        (s.selectedDirectMessage != null ||
            s.selectedChannel?.kind == ChannelKind.text) &&
        (s.workspacePanel == WorkspacePanel.none ||
            s.workspacePanel == WorkspacePanel.search);
  }

  NearLayout nearLayout(BoxConstraints constraints, bool desktop) {
    final width = constraints.maxWidth;
    final available = desktop && voiceWithChat;
    final full =
        available &&
        workspaceFullVoice != null &&
        workspaceFullVoice == widget.state.voiceChannel?.id &&
        widget.state.workspacePanel == WorkspacePanel.none;
    final scale = MediaQuery.textScalerOf(context).scale(14) / 14;
    final center = 480 + 180 * (scale - 1).clamp(0, 2);
    final remaining = width - 248 - center;
    final pane =
        !available ||
            full ||
            workspaceShowMembersDrawer ||
            widget.state.workspacePanel != WorkspacePanel.none ||
            constraints.maxHeight < 480 + 100 * (scale - 1)
        ? 0.0
        : remaining >= 300
        ? 300.0
        : remaining >= 274
        ? 274.0
        : remaining >= 246
        ? 246.0
        : 0.0;
    return NearLayout(available, full, pane, pane > 0 && workspaceNearWanted);
  }

  void focusVoiceEntry() {
    WidgetsBinding.instance.addPostFrameCallback((_) {
      if (!mounted) return;
      final target = workspaceNearTrigger.context != null
          ? workspaceNearTrigger
          : workspaceNearExpand;
      if (target.context != null && target.canRequestFocus) {
        target.requestFocus();
      }
    });
  }

  void setNearWanted(bool value) {
    workspaceMutateView(() => workspaceNearWanted = value);
    focusVoiceEntry();
  }

  void closeVoiceView() {
    final selected = workspaceSelectedScreenIdentity;
    if (selected != null &&
        selected.isNotEmpty &&
        selected != workspacePinnedScreenIdentity) {
      workspaceStopWatchingPinnedScreen();
    }
    workspaceMutateView(() => workspaceFullVoice = null);
    focusVoiceEntry();
  }
}
