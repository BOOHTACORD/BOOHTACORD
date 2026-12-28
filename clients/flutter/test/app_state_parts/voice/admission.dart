part of '../../app_state_test.dart';

void _registerVoiceAdmission() {
  test(
    'voice admission separates capacity, transfer and server uncertainty',
    () async {
      for (final (code, status, expected) in [
        ('VOICE_ROOM_FULL', 409, 'В голосовом канале уже 20 участников.'),
        (
          'ACTIVE_VOICE_LEASE',
          409,
          'Голос уже подключён в другом окне или на другом устройстве.',
        ),
        (
          'VOICE_INTENT_CANCELLED',
          409,
          'Восстановление голосового подключения отменено.',
        ),
        (
          'UNMAPPED',
          408,
          'Время ожидания истекло. Проверьте состояние подключения перед повторным входом.',
        ),
      ]) {
        final api = _FakeApi(
          topology,
          transferFailure: ApiFailure('untrusted', code: code, status: status),
        );
        final state = AppState(api);
        addTearDown(state.dispose);
        await state.joinVoice(
          const GuildChannel(
            id: 'voice-1',
            name: 'Лобби',
            kind: ChannelKind.voice,
            admissionClosed: false,
          ),
        );
        expect(state.error, expected);
        expect(api.voiceTransferAttempts, [true]);
      }
    },
  );
  test('requests an existing voice lease transfer immediately', () async {
    final api = _FakeApi(
      topology,
      voiceFailure: const ApiFailure(
        'Голос уже подключён в другом окне',
        status: 409,
        code: 'ACTIVE_VOICE_LEASE',
      ),
      transferFailure: const ApiFailure('Перенос недоступен', status: 503),
    );
    final state = AppState(api);
    addTearDown(state.dispose);
    const voiceChannel = GuildChannel(
      id: 'voice-1',
      name: 'Лобби',
      kind: ChannelKind.voice,
      admissionClosed: false,
    );

    await state.joinVoice(voiceChannel);

    expect(state.voicePhase, VoicePhase.error);
    expect(api.voiceTransferAttempts, [true]);
    expect(state.error, 'Сервис временно не отвечает. Попробуйте позже.');
  });

  test('reports an unrelated voice admission failure without retry', () async {
    final api = _FakeApi(
      topology,
      transferFailure: const ApiFailure('Вход закрыт', status: 403),
    );
    final state = AppState(api);
    addTearDown(state.dispose);
    const voiceChannel = GuildChannel(
      id: 'voice-1',
      name: 'Лобби',
      kind: ChannelKind.voice,
      admissionClosed: false,
    );

    await state.joinVoice(voiceChannel);

    expect(api.voiceTransferAttempts, [true]);
    expect(state.error, 'Вход в голос отклонён. Обратитесь к администратору.');
  });
}
