part of '../controller.dart';

extension VoiceAdmissionFailure on VoiceController {
  String _admissionText(Object cause) {
    const timeout =
        'Время ожидания истекло. Проверьте состояние подключения перед повторным входом.';
    if (cause is CancelledVoiceAdmission) {
      return 'Голосовое подключение отменено.';
    }
    if (cause is TimeoutException) return timeout;
    if (cause is ConnectException) {
      if (cause.reason == ConnectionErrorReason.Timeout) return timeout;
      if (cause.reason == ConnectionErrorReason.NotAllowed) {
        return 'Голосовое подключение отклонено. Проверьте доступ к каналу.';
      }
    }
    if (cause is! ApiFailure) {
      return 'Не удалось подключиться к голосовому каналу. Проверьте подключение к сети.';
    }
    if (cause.status == 401) return 'Сессия завершена. Войдите снова.';
    if (cause.status == 403) {
      return 'Вход в голос отклонён. Обратитесь к администратору.';
    }
    return switch (cause.code) {
      'VOICE_ROOM_FULL' => 'В голосовом канале уже 20 участников.',
      'ACTIVE_VOICE_LEASE' =>
        'Голос уже подключён в другом окне или на другом устройстве.',
      'VOICE_CHANNEL_UNAVAILABLE' => 'Вход в этот голосовой канал недоступен. Выберите другой голосовой канал.',
      'VOICE_TIMEOUT' => 'Вход в голос временно ограничен администратором. Повторите попытку позже или обратитесь к администратору.',
      'VOICE_INTENT_CANCELLED' =>
        'Восстановление голосового подключения отменено.',
      'MAINTENANCE' => 'Новые подключения к голосу приостановлены из-за обслуживания. Повторите попытку позже.',
      'MAINTENANCE_UNAVAILABLE' => 'Новые подключения к голосу временно недоступны. Повторите попытку позже.',
      'VALIDATION_FAILED' =>
        'Сервер отклонил запрос подключения к голосу как некорректный.',
      _ when cause.status == 404 =>
        'Голосовой канал недоступен. Выберите другой канал.',
      _ when cause.status == 408 => timeout,
      _ when (cause.status ?? 0) >= 500 =>
        'Сервис временно не отвечает. Попробуйте позже.',
      _ => 'Сервер отклонил запрос подключения к голосу. Проверьте доступ к каналу.',
    };
  }

  Future<void> failVoiceAdmission(
    Object cause,
    String? admittedLease, {
    bool presentCause = true,
  }) async {
    stopVoiceConnectionStatsPolling();
    final revoked = _revokedVoiceLeasesDuringJoin.remove(admittedLease);
    final failure = failureOutcome(cause);
    ActionScope.current?.finish(
      !presentCause
          ? 'superseded'
          : revoked != null || cause is VoiceLeaseRevocation
          ? 'rejected'
          : failure.outcome,
      reason: !presentCause
          ? 'generation_changed'
          : revoked != null || cause is VoiceLeaseRevocation
          ? 'revoked'
          : failure.reason,
    );
    if (presentCause && admittedLease != null && revoked != null) {
      _disconnect.server(admittedLease, revoked);
    }
    if (presentCause &&
        admittedLease != null &&
        cause is VoiceLeaseRevocation) {
      _disconnect.server(admittedLease, cause.reason);
    }
    final retryableRecovery =
        voiceRecoveryActive &&
        presentCause &&
        revoked == null &&
        disconnect.notice?.source != 'server' &&
        cause is! VoiceLeaseRevocation &&
        !(cause is ApiFailure &&
            const {401, 403, 404, 409}.contains(cause.status));
    error = !presentCause || retryableRecovery
        ? null
        : disconnect.notice?.message ??
              (revoked != null
                  ? VoiceLeaseRevocation(
                      leaseId: admittedLease!,
                      reason: revoked,
                    ).message
                  : cause is VoiceLeaseRevocation
                  ? cause.message
                  : _admissionText(cause));
    _voicePhase = retryableRecovery
        ? VoicePhase.reconnecting
        : presentCause
        ? VoicePhase.error
        : VoicePhase.idle;
    _room = null;
    _leaseId = null;
    if (!retryableRecovery) _voiceChannel = null;
    mutedScreenShareAudioIdentities.clear();
    try {
      await AndroidAudioDevices.clearNativeOutput();
    } catch (_) {}
  }
}
