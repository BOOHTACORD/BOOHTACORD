import 'package:flutter/services.dart';

enum ScreenSharePhase { idle, starting, sharing, stopping, error }

String screenShareFailureDetail(Object cause) {
  if (cause is UnsupportedError) {
    return 'Захват экрана не поддерживается на этом устройстве.';
  }
  if (cause is PlatformException) {
    return switch (cause.code) {
      'PERMISSION_DENIED' ||
      'permission_denied' ||
      'NotAllowedError' ||
      'SecurityError' =>
        'Разрешите показ экрана в настройках системы и повторите попытку.',
      'NotSupportedError' ||
      'UNSUPPORTED' ||
      'unsupported' => 'Захват экрана не поддерживается на этом устройстве.',
      'NotFoundError' || 'SOURCE_NOT_FOUND' =>
        'Источник недоступен. Выберите другое окно или экран.',
      _ => 'Проверьте источник и подключение к голосовому каналу.',
    };
  }
  return 'Проверьте источник и подключение к голосовому каналу.';
}
