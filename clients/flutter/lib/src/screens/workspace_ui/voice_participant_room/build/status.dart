import '../../native_bindings.dart';
import '../../people_word/component.dart';
import '../lifecycle/context.dart';

extension RoomStatus on WorkspaceVoiceParticipantRoomContext {
  List<Widget> roomStatus(int count) => [
    if (state.voiceChannel?.name case final channel?)
      Text(
        channel,
        style: const TextStyle(fontSize: 15, fontWeight: FontWeight.w600),
      ),
    if (!compact || state.voicePhase == VoicePhase.reconnecting)
      Text(switch (state.voicePhase) {
        VoicePhase.reconnecting =>
          'Восстанавливаем связь · состояние микрофона сохранено',
        VoicePhase.joining => 'Подключение',
        VoicePhase.leaving => 'Выход',
        VoicePhase.listener => 'Режим слушателя',
        VoicePhase.connected => 'В голосе',
        VoicePhase.idle || VoicePhase.error => 'Голос не подключён',
      }, style: const TextStyle(fontSize: 14, fontWeight: FontWeight.w600)),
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
          style: const TextStyle(color: GcColors.accentText, fontSize: 12),
        ),
      ),
  ];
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
