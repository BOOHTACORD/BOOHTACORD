import 'participants/handler.dart';
import '../../error_banner/component.dart';
import '../../people_word/component.dart';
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
              state.voicePhase == VoicePhase.joining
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
              if (state.voiceChannel?.name case final channel?)
                Text(
                  channel,
                  style: const TextStyle(
                    fontSize: 15,
                    fontWeight: FontWeight.w600,
                  ),
                ),
              if (!compact || state.voicePhase == VoicePhase.reconnecting)
                Text(
                  switch (state.voicePhase) {
                    VoicePhase.reconnecting =>
                      'Восстанавливаем связь · состояние микрофона сохранено',
                    VoicePhase.joining => 'Подключение',
                    VoicePhase.leaving => 'Выход',
                    VoicePhase.listener => 'Режим слушателя',
                    _ => 'В голосе',
                  },
                  style: const TextStyle(
                    fontSize: 14,
                    fontWeight: FontWeight.w600,
                  ),
                ),
              Semantics(
                liveRegion: true,
                child: Text(
                  _voiceRoomSummary(participants.length + 1, count),
                  style: const TextStyle(color: GcColors.muted, fontSize: 12),
                ),
              ),
              if (showingLocalScreen != null)
                Semantics(
                  liveRegion: true,
                  label: 'Зрители трансляции: ${audience.length}',
                  child: Text(
                    'Зрители · ${audience.length}',
                    key: const ValueKey('screen-viewer-audience-count'),
                    style: const TextStyle(
                      color: GcColors.accentText,
                      fontSize: 12,
                    ),
                  ),
                ),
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

String _voiceRoomSummary(int participantCount, int screenCount) {
  final people = '$participantCount ${workspacePeopleWord(participantCount)}';
  if (screenCount <= 0) return people;
  final screenWord = switch (screenCount % 100) {
    >= 11 && <= 14 => 'демонстраций',
    _ => switch (screenCount % 10) {
      1 => 'демонстрация',
      2 || 3 || 4 => 'демонстрации',
      _ => 'демонстраций',
    },
  };
  return '$people · $screenCount $screenWord экрана';
}
