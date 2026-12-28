import 'participants/handler.dart';
import '../../error_banner/component.dart';
import 'status.dart';
import '../../native_bindings.dart';

import '../lifecycle/context.dart';
import '../handler_bindings.dart';

mixin WorkspaceVoiceParticipantRoomBuildBinding
    on WorkspaceVoiceParticipantRoomContext {
  @override
  Widget build(BuildContext context) {
    return executeWorkspaceVoiceParticipantRoomBuild(context);
  }
}

extension WorkspaceVoiceParticipantRoomBuildAction
    on WorkspaceVoiceParticipantRoomContext {
  Widget executeWorkspaceVoiceParticipantRoomBuild(
    BuildContext context,
  ) => LayoutBuilder(
    builder: (context, constraints) {
      final wide = !compact && constraints.maxWidth >= voiceRosterBreakpoint;
      if (state.voicePhase == VoicePhase.joining ||
          (state.voicePhase == VoicePhase.reconnecting && room == null)) {
        return Center(
          child: Semantics(
            liveRegion: true,
            child: Text(
              state.voicePhase == VoicePhase.joining &&
                      !state.voice.voiceRecoveryActive
                  ? 'Подключение'
                  : 'Восстанавливаем связь · состояние микрофона сохранено',
            ),
          ),
        );
      }
      final count =
          screens.length +
          (state.screenSharePhase == ScreenSharePhase.sharing ? 1 : 0);
      final message = Text(
        count == 0 ? 'Демонстраций нет' : 'Выберите демонстрацию в списке',
        textAlign: TextAlign.center,
        style: const TextStyle(color: GcColors.textSecondary, fontSize: 14),
      );
      final roster = ColoredBox(
        color: GcColors.sidebar,
        child: SingleChildScrollView(
          key: const ValueKey('voice-participant-list'),
          primary: false,
          padding: const EdgeInsets.symmetric(horizontal: 10, vertical: 12),
          child: Column(
            crossAxisAlignment: CrossAxisAlignment.stretch,
            children: [
              ...roomStatus(count),
              if (!compact && state.error != null)
                WorkspaceErrorBanner(message: state.error!),
              if (!compact && state.microphoneUnavailable)
                VoiceMicrophoneUnavailableNotice(
                  useTouchPushToTalk:
                      state.usesTouchPushToTalk &&
                      state.audioActivationMode == AudioActivationMode.ptt,
                  onRetry: state.audioActivationMode == AudioActivationMode.ptt
                      ? null
                      : () => unawaited(state.toggleMicrophone()),
                ),
              if (!compact && !wide)
                Padding(padding: const EdgeInsets.only(top: 8), child: message),
              const SizedBox(height: 8),
              for (var index = 0; index <= participants.length; index++) ...[
                if (index > 0) const SizedBox(height: 4),
                participantRow(index),
              ],
            ],
          ),
        ),
      );
      if (!wide) return roster;
      return Row(
        children: [
          Expanded(
            child: ColoredBox(
              color: GcColors.canvas,
              child: Center(child: message),
            ),
          ),
          SizedBox(width: voiceRosterWidth, child: roster),
        ],
      );
    },
  );
}
