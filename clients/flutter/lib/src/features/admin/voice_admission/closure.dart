class VoiceClosure {
  const VoiceClosure._(
    this.phase,
    this.pending,
    this.empty,
    this.checkedAt,
    this.unavailable,
  );
  final String phase;
  final int pending;
  final bool? empty;
  final DateTime checkedAt;
  final bool unavailable;

  factory VoiceClosure.read(Object? body) {
    if (body is! Map<String, dynamic> || !body.containsKey('room_empty')) {
      throw const FormatException();
    }
    final phase = body['phase'],
        closed = body['admission_closed'],
        pending = body['pending_revocations'];
    final empty = body['room_empty'],
        detail = body['detail'],
        date = body['checked_at'];
    final checked = date is String ? DateTime.tryParse(date) : null;
    if (phase is! String ||
        !const {
          'open',
          'revoke_pending',
          'room_empty',
          'finalized',
        }.contains(phase) ||
        closed is! bool ||
        closed != (phase != 'open') ||
        pending is! int ||
        pending < 0 ||
        (empty != null && empty is! bool) ||
        checked == null ||
        !checked.isUtc ||
        (detail != null && (detail != 'sfu_unavailable' || empty != null)) ||
        (phase == 'room_empty' && empty != true) ||
        (phase == 'finalized' && empty != true) ||
        ((phase == 'room_empty' || phase == 'finalized') &&
            (pending != 0 || empty == false))) {
      throw const FormatException();
    }
    return VoiceClosure._(
      phase,
      pending,
      empty as bool?,
      checked,
      detail != null,
    );
  }

  String get message {
    if (phase == 'finalized') {
      return 'Завершение закрытия голосового канала подтверждено сервером.';
    }
    if (phase == 'open') {
      return 'По данным сервера вход в голосовой канал открыт.';
    }
    if (phase == 'room_empty') {
      return 'Канал пуст. Завершение закрытия ещё не подтверждено.';
    }
    final room = switch (empty) {
      null => 'О составе канала нет данных.',
      true => 'По последней проверке канал пуст.',
      false => 'В канале ещё есть участники.',
    };
    final progress = pending > 0
        ? 'Отключаем участников.'
        : 'Завершение закрытия ещё не подтверждено.';
    return 'Вход закрыт. $progress $room';
  }

  String get details =>
      'Этап — $phase\nОжидают отзыва доступа — $pending\n'
      'Канал пуст — ${switch (empty) {
        null => "нет данных",
        true => "да",
        false => "нет",
      }}\n'
      'Время проверки — ${checkedAt.toLocal()}${unavailable ? "\nПроверка состава недоступна." : ""}';
}
