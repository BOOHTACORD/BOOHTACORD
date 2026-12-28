part of '../../app_state_test.dart';

void _registerVoiceScreen() {
  test('screen sharing requires an active voice connection', () async {
    final state = AppState(_FakeApi(topology));
    addTearDown(state.dispose);

    await state.startScreenShare();

    expect(state.screenSharePhase, ScreenSharePhase.error);
    expect(
      state.screenShareError,
      'Подключитесь к голосовому каналу перед демонстрацией.',
    );
  });

  test('screen-share errors expose only safe context', () {
    for (final cause in [
      'untrusted source',
      StateError('untrusted capture service'),
      Exception('untrusted encoder'),
      PlatformException(code: 'untrusted', message: 'untrusted source'),
    ]) {
      expect(
        screenShareFailureDetail(cause),
        'Проверьте источник и подключение к голосовому каналу.',
      );
    }
    expect(
      screenShareFailureDetail(PlatformException(code: 'permission_denied')),
      contains('Разрешите'),
    );
    expect(
      screenShareFailureDetail(UnsupportedError('untrusted')),
      contains('не поддерживается'),
    );
  });
}
