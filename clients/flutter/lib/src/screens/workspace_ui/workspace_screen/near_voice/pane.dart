import '../../native_bindings.dart';
import '../../voice_dock/component.dart';
import 'roster.dart';
import '../lifecycle/context.dart';
import 'layout.dart';

extension NearVoicePanel on WorkspaceScreenStateContext {
  Widget voiceTrigger(NearLayout layout) {
    final state = widget.state;
    final name = state.voiceChannel!.name;
    return SizedBox(
      width: double.infinity,
      child: TextButton.icon(
        key: const ValueKey('near-voice-trigger'),
        focusNode: workspaceNearTrigger,
        icon: const Icon(Icons.spatial_audio_off_outlined),
        label: const Text('Разговор'),
        onPressed: () =>
            layout.canExpand ? setNearWanted(true) : openVoiceView(),
        style: TextButton.styleFrom(minimumSize: const Size(0, 44)),
      ).withVoiceHint(name, state.voicePhase),
    );
  }

  void openVoiceView() {
    if (widget.state.workspacePanel == WorkspacePanel.search) {
      widget.state.closeSearchPanel();
    }
    workspaceFullOrigin = widget.state.workspace.selectionRevision;
    workspaceMutateView(
      () => workspaceFullVoice = widget.state.voiceChannel?.id,
    );
  }

  Widget conversationPane() {
    final state = widget.state;
    return Focus(
      focusNode: workspaceNearFocus,
      canRequestFocus: false,
      child: ColoredBox(
        key: const ValueKey('near-voice-pane'),
        color: GcColors.sidebar,
        child: Column(
          children: [
            Padding(
              padding: const EdgeInsets.only(left: 14, top: 6, bottom: 6),
              child: Row(
                children: [
                  const Expanded(
                    child: Text(
                      'Разговор рядом',
                      style: TextStyle(
                        fontSize: 14,
                        fontWeight: FontWeight.w600,
                      ),
                    ),
                  ),
                  IconButton(
                    focusNode: workspaceNearExpand,
                    tooltip: 'Развернуть разговор',
                    onPressed: openVoiceView,
                    icon: const Icon(Icons.open_in_full),
                  ),
                  IconButton(
                    tooltip: 'Свернуть разговор',
                    onPressed: () => setNearWanted(false),
                    icon: const Icon(Icons.chevron_right),
                  ),
                ],
              ),
            ),
            const Divider(height: 1),
            Expanded(child: conversationRoster()),
            WorkspaceVoiceDock(state: state),
          ],
        ),
      ),
    );
  }
}

extension on Widget {
  Widget withVoiceHint(String name, VoicePhase phase) => Tooltip(
    message:
        '$name · ${switch (phase) {
          VoicePhase.joining => 'Подключение',
          VoicePhase.reconnecting => 'Переподключение',
          VoicePhase.leaving => 'Выход',
          VoicePhase.connected => 'Голос подключён',
          VoicePhase.listener => 'Слушатель',
          VoicePhase.error => 'Ошибка подключения',
          VoicePhase.idle => 'Нет подключения',
        }}',
    child: this,
  );
}
