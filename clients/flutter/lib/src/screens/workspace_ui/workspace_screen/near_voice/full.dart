import '../../native_bindings.dart';
import '../../voice_room/component.dart';
import '../lifecycle/context.dart';
import 'layout.dart';

extension NearFullRoom on WorkspaceScreenStateContext {
  Widget pinControl(String selected) {
    final pinned = selected == workspacePinnedScreenIdentity;
    return IconButton(
      tooltip: pinned ? 'Открепить просмотр' : 'Закрепить просмотр',
      isSelected: pinned,
      icon: const Icon(Icons.push_pin_outlined),
      selectedIcon: const Icon(Icons.push_pin),
      onPressed: () => workspaceMutateView(
        () => workspacePinnedScreenIdentity = pinned ? null : selected,
      ),
    );
  }

  Widget? get roomPinControl {
    final selected = workspaceVisibleVoiceScreenIdentity;
    if (!workspaceDesktop ||
        selected == null ||
        selected.isEmpty ||
        widget.state.workspacePanel != WorkspacePanel.none) {
      return null;
    }
    return Row(
      children: [
        pinControl(selected),
        Expanded(
          child: Text(
            workspacePinnedScreenIdentity == selected
                ? 'Просмотр закреплён'
                : 'Закрепить просмотр',
          ),
        ),
      ],
    );
  }

  Widget fullVoiceView() {
    final selected = workspaceSelectedScreenIdentity;
    return Column(
      key: const ValueKey('near-voice-full'),
      children: [
        Row(
          children: [
            IconButton(
              autofocus: true,
              tooltip: 'Вернуться в чат',
              icon: const Icon(Icons.arrow_back),
              onPressed: closeVoiceView,
            ),
            const Expanded(child: Text('К переписке')),
            if (selected != null && selected.isNotEmpty) pinControl(selected),
          ],
        ),
        Expanded(
          child: WorkspaceVoiceRoom(
            state: widget.state,
            channel: widget.state.voiceChannel!,
            selectedScreenIdentity: selected,
            onSelectScreen: workspaceSelectVoiceScreen,
            pinnedMiniVisible: false,
            fullscreenSelection: workspaceFullscreenScreenSelection,
            onFullscreenSelectionChanged: workspaceSetFullscreenScreenSelection,
            pinnedScreenIdentity: workspacePinnedScreenIdentity,
          ),
        ),
      ],
    );
  }
}
