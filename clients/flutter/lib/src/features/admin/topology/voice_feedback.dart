part of 'mutation_controller.dart';

mixin _VoiceFeedback on _AdminTopologyMutationBase {
  void _startVoice(String id) {
    voiceTarget = id;
    inspection = null;
    voiceDenied = false;
    begin();
  }

  String _failure(Object cause, bool reading) {
    final code = cause is ApiFailure ? cause.status : null;
    voiceDenied = code == 401 || code == 403;
    if (code == 401) return 'Сессия завершена. Войдите снова.';
    if (code == 403) {
      return 'Недостаточно прав для управления голосовым каналом.';
    }
    if (!reading && code == 409) {
      return 'Структура изменилась. Проверьте выбранный канал и его состояние.';
    }
    if (cause is FormatException) {
      return 'Не удалось подтвердить состояние канала. Проверьте его позже.';
    }
    if (reading) {
      return 'Не удалось проверить, завершено ли отключение. Проверьте состояние позже.';
    }
    return 'Сервер не подтвердил закрытие входа. Проверьте состояние канала перед повторным действием.';
  }

  Future<void> closeAndRefresh(GuildChannel channel, int revision) async {
    if (_disposed || busy) return;
    needsInspection = true;
    _startVoice(channel.id);
    try {
      await api.closeVoiceAdmission(
        channelId: channel.id,
        expectedRevision: revision,
      );
      if (_disposed) return;
      status =
          'Вход в «${channel.name}» закрыт. Отключение участников ещё не подтверждено.';
    } catch (cause) {
      if (_disposed) return;
      error = _failure(cause, false);
    } finally {
      if (!_disposed && !voiceDenied) {
        try {
          await refreshTopology();
        } catch (_) {
          if (!_disposed) {
            error =
                '${status ?? error ?? "Состояние неизвестно."} Не удалось обновить список каналов.';
          }
        }
      }
      finish();
    }
  }

  Future<void> inspectVoiceClosure(GuildChannel channel) async {
    final current = currentChannel(channel.id);
    if (_disposed ||
        busy ||
        current?.kind != ChannelKind.voice ||
        (voiceTarget == channel.id && voiceDenied)) {
      return;
    }
    final previous = voiceTarget == channel.id && inspection != null;
    _startVoice(channel.id);
    needsInspection = true;
    try {
      final result = await api.inspectVoiceClosure(channel.id);
      if (_disposed) return;
      inspection = result;
      status = result.message;
      needsInspection = result.phase != 'open';
    } catch (cause) {
      if (_disposed) return;
      final failure = _failure(cause, true);
      error = previous ? 'Предыдущие данные устарели. $failure' : failure;
    } finally {
      finish();
    }
  }
}
