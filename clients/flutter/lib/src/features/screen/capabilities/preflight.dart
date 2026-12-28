import 'package:flutter/foundation.dart';

/// Source implementation support, not a hardware acceptance result. No capture
/// or permission request occurs here; returned tracks remain authoritative.
class ScreenPreflight {
  const ScreenPreflight({
    required this.captureConfigured,
    required this.captureAudioConfigured,
    required this.videoLabel,
    required this.audioLabel,
    required this.viewerLabel,
  });
  final bool captureConfigured;
  final bool captureAudioConfigured;
  final String videoLabel, audioLabel, viewerLabel;
  static ScreenPreflight detect({
    required TargetPlatform platform,
    bool web = false,
    bool selecting = false,
    bool sourceAvailable = false,
    bool sourceError = false,
  }) {
    final supported =
        !web &&
        {
          TargetPlatform.linux,
          TargetPlatform.windows,
          TargetPlatform.macOS,
          TargetPlatform.android,
          TargetPlatform.iOS,
        }.contains(platform);
    final video = !supported
        ? 'Захват экрана недоступен на этой платформе.'
        : platform == TargetPlatform.iOS
        ? 'Можно показать только содержимое BOOHTACORD. Система проверит разрешение при запуске.'
        : selecting && sourceError
        ? 'Список источников недоступен. Повторите загрузку.'
        : selecting && !sourceAvailable
        ? 'Проверяем доступные экраны и окна.'
        : 'Система проверит разрешение на показ экрана при запуске.';
    final audio = !supported
        ? 'Звук экрана на этой платформе недоступен.'
        : switch (platform) {
            TargetPlatform.windows => 'Можно запросить звук экрана. Передача зависит от выбранного источника и разрешений Windows.',
            TargetPlatform.linux => 'Можно запросить звук экрана. Передача зависит от настроек звука в системе и поддержки в этой сборке.',
            TargetPlatform.macOS => 'Можно запросить звук экрана. Нужны macOS 13 или новее и разрешение на запись экрана.',
            TargetPlatform.android => 'Android 10+: понадобится разрешение записи аудио; приложение-источник может запретить захват.',
            TargetPlatform.iOS => 'iOS: звук передаётся через системный ReplayKit broadcast; приложение-источник может ограничить захват.',
            _ => 'Звук экрана на этой платформе недоступен.',
          };
    return ScreenPreflight(
      captureConfigured: supported && !sourceError,
      captureAudioConfigured: supported,
      videoLabel: video,
      audioLabel: audio,
      viewerLabel:
          'Просмотр чужой демонстрации и голосовой канал остаются доступны.',
    );
  }
}
