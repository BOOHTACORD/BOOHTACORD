import '../../native_bindings.dart';
import '../lifecycle/context.dart';
import 'layout.dart';

extension ConversationStatus on WorkspaceScreenStateContext {
  void focusCommands() {
    for (final node in workspaceCommandGroup.traversalDescendants) {
      if (node.canRequestFocus) {
        node.requestFocus();
        return;
      }
    }
  }

  Widget voiceStatus(NearLayout layout, VoidCallback open) {
    final state = widget.state;
    final collapsed = layout.available && !layout.full && !layout.expanded;
    final name = state.voiceChannel!.name;
    final label = switch (state.voicePhase) {
      VoicePhase.joining => 'Подключение',
      VoicePhase.reconnecting => 'Переподключение',
      VoicePhase.leaving => 'Выход',
      VoicePhase.listener ||
      VoicePhase.connected when state.deafenChanging => 'Меняем звук…',
      VoicePhase.listener ||
      VoicePhase.connected when state.deafened => 'Звук выключен',
      VoicePhase.listener ||
      VoicePhase.connected when state.microphoneUnavailable => 'Нет микрофона',
      VoicePhase.connected when state.microphoneMuted => 'Микрофон выкл.',
      VoicePhase.connected => 'На связи',
      VoicePhase.listener => 'Слушатель',
      VoicePhase.error => 'Ошибка подключения',
      VoicePhase.idle => 'Нет подключения',
    };
    return SizedBox(
      key: const ValueKey('conversation-status'),
      width: double.infinity,
      child: TextButton(
        key: ValueKey(collapsed ? 'near-voice-trigger' : 'voice-status-focus'),
        focusNode: collapsed ? workspaceNearTrigger : null,
        onPressed: collapsed ? open : focusCommands,
        style: TextButton.styleFrom(minimumSize: const Size(0, 48)),
        child: Row(
          children: [
            Icon(
              state.deafened
                  ? Icons.headset_off
                  : state.microphoneMuted
                  ? Icons.mic_off
                  : Icons.spatial_audio_off_outlined,
            ),
            const SizedBox(width: 8),
            Expanded(
              child: Tooltip(
                message: '$name · $label',
                excludeFromSemantics: true,
                child: Column(
                  crossAxisAlignment: CrossAxisAlignment.start,
                  mainAxisSize: MainAxisSize.min,
                  children: [
                    Text(
                      collapsed ? 'Разговор' : name,
                      semanticsLabel: collapsed ? 'Разговор · $name' : name,
                      maxLines: 1,
                      overflow: TextOverflow.ellipsis,
                    ),
                    Text(
                      label,
                      maxLines: 2,
                      overflow: TextOverflow.ellipsis,
                      style: const TextStyle(
                        fontSize: 12,
                        color: GcColors.textSecondary,
                      ),
                    ),
                  ],
                ),
              ),
            ),
          ],
        ),
      ),
    );
  }
}
