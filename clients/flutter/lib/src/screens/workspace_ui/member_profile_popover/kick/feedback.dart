import '../../native_bindings.dart';

enum KickStep { confirm, retry, check, blocked }

class KickFeedback {
  const KickFeedback(this.message, this.step, {this.success = false});

  final String message;
  final KickStep step;
  final bool success;

  static KickFeedback failure(Object cause) {
    final status = cause is ApiFailure ? cause.status : null;
    return switch (status) {
      401 => const KickFeedback('Сессия истекла.', KickStep.blocked),
      403 => const KickFeedback('Нет прав на отключение.', KickStep.blocked),
      404 ||
      410 => const KickFeedback('Участник недоступен.', KickStep.blocked),
      409 => const KickFeedback(
        'Состав канала изменился. Проверьте состояние перед повтором.',
        KickStep.check,
      ),
      429 || 503 => const KickFeedback(
        'Не удалось отключить участника. Повторите позже.',
        KickStep.retry,
      ),
      _ => const KickFeedback(
        'Результат отключения неизвестен. Проверьте состояние.',
        KickStep.check,
      ),
    };
  }

  static KickFeedback result(int revoked) => KickFeedback(
    revoked > 0
        ? 'Разрешение на голосовое подключение отозвано. Отключение может занять время.'
        : 'Активное голосовое подключение не найдено.',
    KickStep.blocked,
    success: true,
  );

  static const unavailable = KickFeedback(
    'Не удалось проверить состав канала.',
    KickStep.check,
  );

  static KickFeedback verify(
    List<VoiceRoomRoster> rooms,
    String channel,
    String target,
  ) {
    final room = rooms.where((room) => room.channelId == channel).firstOrNull;
    if (room == null) return unavailable;
    return room.participants.any((person) => person.accountId == target)
        ? const KickFeedback('Участник по-прежнему в канале.', KickStep.retry)
        : const KickFeedback(
            'Участника больше нет в составе канала.',
            KickStep.blocked,
            success: true,
          );
  }
}
